// The terminal and phone exchange one CSV row per word occurrence.
export const LABELS = [
  "wordInLOC", "wordInSize", "wordInView", "wordInAmen",
  "wordInPropType", "wordInPropVibe", "wordInPrice", "wordInPropCond"
];

const titleFields = ["prop_id", "dateInsideAir", "name", "selection_topic", "selection_group", "status"];
const columns = ["sample_id", "prop_id", "dateInsideAir", "name", "word_id", "word",
  "selection_topic", "selection_group", "status", ...LABELS];

function records(text) {
  // Only unquoted line endings separate records. Preserve line breaks inside titles.
  const result = [];
  let row = [], field = "", quoted = false, closed = false;
  for (let i = 0; i <= text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === undefined) throw new Error("The CSV ends inside a quoted field.");
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (ch === "," || ch === "\r" || ch === "\n" || ch === undefined) {
      if (row.length || field || closed || ch === ",") row.push(field);
      field = "";
      closed = false;
      if (ch !== ",") {
        if (row.length) result.push(row);
        row = [];
        if (ch === "\r" && text[i + 1] === "\n") i++;
      }
    } else if (!closed && !field && ch === '"') {
      quoted = true;
    } else if (closed || ch === '"') {
      throw new Error("Check the quotation marks in this CSV.");
    } else {
      field += ch;
    }
  }
  return result;
}

function validId(value) {
  return /^\d+$/.test(value) && Number.isSafeInteger(Number(value));
}

function validate(rows, kind) {
  const counts = kind === "random" ? new Map([["all/random", 350]]) : new Map([
    ["price/likely", 80], ["price/borderline", 20],
    ["property_condition/likely", 80], ["property_condition/borderline", 20]
  ]);
  const names = new Set(), properties = new Set();
  let first, lastWord;
  for (const row of rows) {
    const id = row.sample_id;
    if (!validId(id) || !validId(row.word_id) || !row.prop_id || !row.name || !row.word) {
      throw new Error("A title, word or ID is missing or invalid.");
    }
    if (first?.sample_id !== id) {
      if (+id !== names.size + 1 || properties.has(row.prop_id) || names.has(row.name)) {
        throw new Error("Check for missing or duplicate titles in the sample.");
      }
      const date = new Date(row.dateInsideAir);
      if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== row.dateInsideAir) {
        throw new Error(`Check the date for title ${id}.`);
      }
      if (!["pending", "skipped", "confirmed"].includes(row.status)) {
        throw new Error(`Check the review status for title ${id}.`);
      }
      properties.add(row.prop_id);
      names.add(row.name);
      const key = row.selection_topic + "/" + row.selection_group;
      if (!counts.get(key)) throw new Error("This file mixes samples or has invalid title groups.");
      counts.set(key, counts.get(key) - 1);
      first = row;
      lastWord = -1;
    } else if (titleFields.some(field => row[field] !== first[field])) {
      throw new Error(`Rows for title ${id} disagree. Check the original CSV.`);
    }

    // Gaps in token positions and repeated words are both valid.
    if (+row.word_id === lastWord) throw new Error(`Duplicate word ID in title ${id}.`);
    lastWord = +row.word_id;
    LABELS.forEach((label, index) => {
      const required = row.status === "confirmed" && (kind === "random" || index >= 6);
      if (required ? !["0", "1"].includes(row[label]) : row[label] !== "") {
        throw new Error(`Labels in title ${id} do not match the sample or review status.`);
      }
    });
  }
  if ([...counts.values()].some(Boolean)) {
    throw new Error("Import the complete sample of 350 random or 200 enriched titles.");
  }
}

export function parseSample(text) {
  if (text.includes("\0")) throw new Error("Choose a UTF-8 CSV file.");
  const [header, ...data] = records(text.replace(/^\uFEFF/, ""));
  if (header?.length !== columns.length || !columns.every(key => header.includes(key))) {
    throw new Error("Choose a WordTagging sample CSV with the original column names.");
  }
  const rows = data.map((fields, index) => {
    if (fields.length !== columns.length) throw new Error(`Check the columns in CSV record ${index + 2}.`);
    return Object.fromEntries(header.map((key, i) => [key, fields[i]]));
  });
  rows.sort((a, b) => a.sample_id - b.sample_id || a.word_id - b.word_id);
  const kind = rows[0]?.selection_group === "random" ? "random" : "enriched";
  validate(rows, kind);
  return { kind, rows };
}

function escapeField(value) {
  return /[",\r\n]/.test(value) ? '"' + value.replaceAll('"', '""') + '"' : value;
}

export function serializeSample(rows) {
  const lines = rows.map(row => columns.map(key => escapeField(row[key])).join(","));
  return columns.join(",") + "\n" + lines.join("\n") + "\n";
}
