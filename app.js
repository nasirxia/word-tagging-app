import { LABELS, parseSample, serializeSample } from './csv.js';

const $ = id => document.getElementById(id);
const names = ['Location', 'Size', 'View', 'Amenity', 'Type', 'Vibe', 'Price', 'PropCond'];
const sampleName = { random: 'Random sample', enriched: 'Enriched sample' };
const samples = new Map();
let db, sample, titles, queue, topics, marks, selection, edits, applied;
let busy = false;
let lastAdvance = -Infinity;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function icon(id) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS(svg.namespaceURI, 'use');
  use.setAttribute('href', '#' + id);
  svg.setAttribute('aria-hidden', 'true');
  svg.append(use);
  return svg;
}

function notice(message = '') {
  $('notice').hidden = !message;
  $('notice').textContent = message;
  if (message) window.scrollTo(0, 0);
}

// One snapshot per sample. Only advance after IndexedDB commits the entire edit.
function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('word-tagging-v1', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('samples', { keyPath: 'kind' });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      db = request.result;
      const read = db.transaction('samples').objectStore('samples').getAll();
      read.onerror = () => reject(read.error);
      read.onsuccess = () => resolve(read.result);
    };
  });
}

function storeSnapshot(kind, rows) {
  const expected = samples.get(kind)?.revision;
  const snapshot = { kind, rows, revision: crypto.randomUUID(), savedAt: Date.now() };
  return new Promise((resolve, reject) => {
    const tx = db.transaction('samples', 'readwrite');
    const store = tx.objectStore('samples');
    const read = store.get(kind);
    let conflict = false;
    read.onsuccess = () => {
      if (read.result?.revision !== expected) {
        conflict = true;
        tx.abort();
      } else {
        store.put(snapshot);
      }
    };
    tx.onabort = () => reject(new Error(conflict
      ? 'This sample changed in another tab. Reopen the app to load the latest copy.'
      : 'Could not save on this device. Check available storage and try again.'));
    tx.oncomplete = () => {
      samples.set(kind, snapshot);
      resolve(snapshot);
    };
  });
}

function groupTitles(rows) {
  const grouped = [];
  for (const row of rows) (grouped[Number(row.sample_id) - 1] ??= []).push(row);
  return grouped;
}

function count(grouped, status) {
  return grouped.filter(words => words[0].status === status).length;
}

function showLibrary() {
  if (busy) return;
  if (sample && edits.length && !confirm('Leave without saving the edits to this title?')) return;
  sample = null;
  notice();
  $('back-icon').setAttribute('hidden', '');
  $('review').hidden = true;
  $('library').hidden = false;
  $('art').toggleAttribute('hidden', samples.size > 0);
  $('welcome-title').textContent = samples.size ? 'Your samples' : 'Open a sample';
  $('intro').textContent = samples.size ? 'Continue a review saved on this device.'
    : 'Choose a WordTagging CSV to review listing titles, one at a time.';
  $('saved').replaceChildren();
  for (const item of samples.values()) {
    const grouped = groupTitles(item.rows);
    const button = element('button');
    const name = element('span', '', sampleName[item.kind]);
    name.append(element('small', '', count(grouped, 'confirmed') + ' of ' + grouped.length + ' confirmed'));
    button.append(name, icon('arrow'));
    button.onclick = () => openSample(item);
    $('saved').append(button);
  }
  window.scrollTo(0, 0);
}

async function importCSV(file) {
  if (!file || busy) return;
  busy = $('import').disabled = true;
  notice();
  try {
    if (file.size > 8 * 1024 * 1024) throw new Error('Choose a single sample CSV under 8 MB.');
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    const { kind, rows } = parseSample(text);
    const previous = samples.get(kind);
    if (previous) {
      const saved = count(groupTitles(previous.rows), 'confirmed');
      const incoming = count(groupTitles(rows), 'confirmed');
      if (!confirm('Replace the saved ' + kind + ' sample (' + saved + ' confirmed) with this file (' +
          incoming + ' confirmed)? Any edits missing from the file will be lost. Cancel to export a backup first.')) return;
    }
    openSample(await storeSnapshot(kind, rows));
  } catch (error) {
    notice(error instanceof TypeError ? 'Choose a UTF-8 CSV file.' : error.message);
  } finally {
    $('file').value = '';
    busy = $('import').disabled = false;
  }
}

function download(file) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

async function exportCSV() {
  if (busy) return;
  if (edits.length && !confirm('Export saved titles only? Choose Cancel and tap Save & next to include this edit.')) return;
  const file = new File([serializeSample(sample.rows)], 'topic_' + sample.kind + '_prompt3.csv',
    { type: 'text/csv' });
  if (navigator.share && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  download(file);
}

function openSample(item) {
  sample = item;
  topics = sample.kind === 'random' ? [0, 1, 2, 3, 4, 5, 6, 7] : [6, 7];
  titles = groupTitles(sample.rows);
  // Match the terminal. Each title gets at most one turn per pass.
  queue = ['pending', 'skipped'].flatMap(status => titles.filter(words => words[0].status === status));
  $('library').hidden = true;
  $('back-icon').removeAttribute('hidden');
  $('review').hidden = false;
  $('sample-name').textContent = sampleName[sample.kind];
  renderTitle();
}

function renderTitle() {
  const progress = document.querySelector('progress');
  const done = count(titles, 'confirmed');
  const skipped = count(titles, 'skipped');
  progress.max = titles.length;
  progress.value = done;
  $('progress-label').textContent = done + ' of ' + titles.length + ' confirmed' + (skipped ? ' · ' + skipped + ' skipped' : '');
  $('workspace').hidden = !queue.length;
  $('finish').hidden = !!queue.length;
  edits = [];
  notice();
  window.scrollTo(0, 0);
  if (!queue.length) {
    $('finish-title').textContent = skipped ? 'End of this pass' : 'All titles confirmed';
    $('finish-message').textContent = skipped
      ? skipped + (skipped === 1 ? ' title is' : ' titles are') + ' still blank. Review these now or export your progress.'
      : 'Your labels are saved on this device. Export a copy to Files for your records.';
    $('finish-action').textContent = skipped ? 'Review skipped titles' : 'Export CSV';
    $('finish-action').onclick = skipped ? () => openSample(sample) : exportCSV;
    return;
  }
  const words = queue[0];
  marks = words.map(() => 0);
  selection = new Set();
  applied = false;
  $('number').textContent = 'Title ' + words[0].sample_id.padStart(3, '0');
  $('title').textContent = words[0].name;
  $('words').replaceChildren(...words.map((row, index) => {
    const button = element('button', 'word', row.word);
    button.dir = 'auto';
    button.append(element('span', 'lines'));
    button.onclick = () => {
      if (applied) selection.clear();
      applied = false;
      if (selection.has(index)) selection.delete(index);
      else selection.add(index);
      update();
    };
    return button;
  }));
  $('topics').replaceChildren(...topics.map(topic => {
    const button = element('button', 'topic t' + topic);
    button.append(element('i', 'swatch'), names[topic], icon('tick'));
    if (topic === 7) button.title = 'Property Condition';
    button.onclick = () => toggle(topic);
    return button;
  }));
  update();
}

// Each of the eight bits records one topic for a single word occurrence.
function toggle(topic) {
  if (!selection.size) return;
  edits.push({ marks: marks.slice(), selection: new Set(selection) });
  const bit = 1 << topic;
  const remove = [...selection].every(i => marks[i] & bit);
  for (const i of selection) marks[i] = remove ? marks[i] & ~bit : marks[i] | bit;
  applied = true;
  update();
}

function update() {
  const n = selection.size;
  $('undo').disabled = !edits.length;
  $('clear').disabled = !n;
  $('hint').textContent = !n ? 'Tap words, then choose a topic.'
    : n + (n === 1 ? ' word selected' : ' words selected');
  for (const [i, button] of Array.from($('words').children).entries()) {
    const tags = topics.filter(t => marks[i] & (1 << t));
    button.setAttribute('aria-pressed', selection.has(i));
    button.setAttribute('aria-label', [queue[0][i].word, ...tags.map(t => names[t])].join(', '));
    button.lastChild.replaceChildren(...tags.map(t => element('i', 't' + t)));
  }
  $('marks').replaceChildren();
  topics.forEach((t, index) => {
    const bit = 1 << t;
    const button = $('topics').children[index];
    const marked = [...selection].filter(i => marks[i] & bit).length;
    button.disabled = !n;
    button.setAttribute('aria-pressed', !marked ? 'false' : marked === n ? 'true' : 'mixed');
    const phrases = [];
    queue[0].forEach(({ word }, i) => {
      if (!(marks[i] & bit)) return;
      if (i && marks[i - 1] & bit) phrases[phrases.length - 1] += ' ' + word;
      else phrases.push(word);
    });
    if (!phrases.length) return;
    const row = element('div', 'assignment t' + t);
    const label = element('b');
    label.append(element('i', 'swatch'), names[t]);
    row.append(label, element('span', '', phrases.join(' · ')));
    $('marks').append(row);
  });
}

async function advance(skip) {
  // A double tap must not mark the next title as all zero or skip it.
  if (busy || !queue.length || performance.now() - lastAdvance < 350) return;
  if (skip && marks.some(Boolean) && !confirm('Skip this title and discard its unsaved labels?')) return;
  busy = true;
  $('workspace').inert = true;
  notice();
  const words = queue[0];
  try {
    const rows = sample.rows.slice();
    const changed = words.map((word, i) => {
      const row = { ...word, status: skip ? 'skipped' : 'confirmed' };
      for (const topic of topics) row[LABELS[topic]] = skip ? '' : (marks[i] & (1 << topic)) ? '1' : '0';
      return row;
    });
    rows.splice(rows.indexOf(words[0]), words.length, ...changed);
    sample = await storeSnapshot(sample.kind, rows);
    titles[Number(words[0].sample_id) - 1] = changed;
    lastAdvance = performance.now();
    queue.shift();
    renderTitle();
  } catch (error) {
    notice(error.message);
  } finally {
    $('workspace').inert = false;
    busy = false;
  }
}

$('help').onclick = () => $('guide').showModal();
$('dismiss').onclick = () => $('guide').close();
$('home').onclick = () => { if (sample) showLibrary(); };
$('import').onclick = () => $('file').click();
$('file').onchange = () => importCSV($('file').files[0]);
$('export').onclick = exportCSV;
$('undo').onclick = () => {
  if (!edits.length) return;
  ({ marks, selection } = edits.pop());
  applied = true;
  update();
};
$('clear').onclick = () => {
  selection.clear();
  applied = false;
  update();
};
$('skip').onclick = () => advance(true);
$('confirm').onclick = () => advance(false);

async function setupOffline() {
  // A failed service worker installation can leave ready pending indefinitely.
  const timeout = setTimeout(() => { $('offline').textContent = 'Online only'; }, 15000);
  try {
    await navigator.serviceWorker.register('./sw.js');
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
    }
    $('offline').classList.add('ready');
    $('offline').textContent = 'Offline ready';
  } catch {
    $('offline').textContent = 'Online only';
  } finally {
    clearTimeout(timeout);
  }
}

openDatabase().then(saved => {
  for (const item of saved) samples.set(item.kind, item);
  if (saved.length) openSample(saved.sort((a, b) => b.savedAt - a.savedAt)[0]);
  else showLibrary();
  setupOffline();
}).catch(() => {
  $('offline').textContent = 'Storage unavailable';
  notice('Unable to open local storage. Open the app in a regular browser window with website data enabled.');
});
