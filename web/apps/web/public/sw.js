// Service worker of the web version: the app's own files are cached at install, the content pack comes from the
// "Download for offline use" cache first. The PC version does not use it.
const VERSION = '__VERSION__';
const FILES = ['__FILES__'];
const SHELL = `lola-shell-${VERSION}`;

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    await cache.addAll(FILES.map((u) => new Request(u, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith('lola-shell-') && name !== SHELL) await caches.delete(name);
    await self.clients.claim();
  })());
});

/** <audio> and <video> ask for parts of a file; a cached answer is the whole file. */
async function part(response, range) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!m) return response;
  const body = await response.blob(), size = body.size;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  const headers = new Headers(response.headers);
  headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
  headers.set('Content-Length', String(end - start + 1));
  headers.set('Accept-Ranges', 'bytes');
  return new Response(body.slice(start, end + 1), { status: 206, headers });
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || e.request.headers.has('X-Lola-Download')) return;
  if (url.pathname.startsWith('/content/')) {
    e.respondWith((async () => {
      if (url.pathname === '/content/version.json') {
        // the newest version when there is a network, else the one that was seen last
        const cache = await caches.open('lola-version');
        try {
          const r = await fetch(e.request);
          if (r.ok) await cache.put('/content/version.json', r.clone());
          return r;
        } catch (error) {
          const kept = await cache.match('/content/version.json');
          if (kept) return kept;
          throw error;
        }
      }
      const hit = await caches.match(url.href, { cacheName: `lola-content-${url.searchParams.get('v')}` });
      if (!hit) return fetch(e.request);
      const range = e.request.headers.get('Range');
      return range ? part(hit, range) : hit;
    })());
    return;
  }
  e.respondWith((async () => {
    const hit = await caches.match(e.request.mode === 'navigate' ? '/' : url.pathname, { cacheName: SHELL });
    if (!hit) return fetch(e.request);
    const range = e.request.headers.get('Range');
    return range ? part(hit, range) : hit;
  })());
});
