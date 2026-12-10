/* sw.js — ホーム画面から開いたとき、ネットが無くても遊べるようにする。
 * 画面 (HTML・CSS・JS) はネット優先: つながっていれば毎回最新を取りにいく (直したのに古い画面が出る、を避ける)。
 * アイコンなど変わらない物はキャッシュ優先。
 * 中身を変えたら CACHE の番号を 1 つ上げる。 */
const CACHE = 'shizuku-v6';
const FILES = ['./', './index.html', './styles.css', './core.js', './app.js', './manifest.json',
  './icon.svg', './apple-touch-icon.png', './icon-192.png', './icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const fresh = req.mode === 'navigate' || /\.(html|css|js|json)$/.test(new URL(req.url).pathname);
  if (fresh) {
    e.respondWith(fetch(req, { cache: 'no-store' }).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true })
      .then((hit) => hit || (req.mode === 'navigate' ? caches.match('./index.html') : undefined))
      .then((hit) => hit || Response.error())));
  } else {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    })));
  }
});
