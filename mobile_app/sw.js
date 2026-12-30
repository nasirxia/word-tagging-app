// Cache only public application files. Never intercept CSV or other site requests.
const base = self.registration.scope;
const prefix = 'word-tagging:' + base;
const version = prefix + ':v1';
const files = [
  'index.html', 'style.css', 'app.js', 'csv.js', 'manifest.json',
  'icons/tag-180.png', 'icons/tag-192.png', 'icons/tag-512.png'
].map(path => new URL(path, base).href);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(version).then(cache =>
    cache.addAll(files.map(url => new Request(url, { cache: 'reload' })))
  ));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter(key => key.startsWith(prefix) && key !== version);
    await Promise.all(old.map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  url.search = '';
  const key = url.href === base ? files[0] : url.href;
  if (event.request.method !== 'GET' || !files.includes(key)) return;
  event.respondWith((async () => {
    const cache = await caches.open(version);
    const cached = await cache.match(key);
    if (cached) return cached;
    const response = await fetch(event.request);
    if (response.ok) await cache.put(key, response.clone());
    return response;
  })());
});
