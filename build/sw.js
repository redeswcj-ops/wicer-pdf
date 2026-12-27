// Plantilla: `build/site.ts` rellena las listas y la versión en cada compilación.
const SHELL_CACHE = 'wicer-pdf-__VERSION__';
const OCR_CACHE = '__OCR_CACHE__';
const PAGES = __PAGES__;
const FILES = __FILES__;
const OCR_FILES = __OCR_FILES__;
const NAVIGATION_TIMEOUT_MS = 5000;

/** Una respuesta redirigida no sirve para abrir una página desde la caché. */
const plain = async (res) =>
  res.redirected ? new Response(await res.blob(), { status: res.status, headers: res.headers }) : res;

async function store(cache, url) {
  // Los archivos de /assets llevan su huella en el nombre: si ya están, sirven tal cual.
  const known = url.startsWith('/assets/') && (await caches.match(url, { ignoreVary: true }));
  const res = known || (await fetch(url, { cache: url.startsWith('/assets/') ? 'default' : 'reload' }));
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  await cache.put(url, await plain(res));
}

async function storeAll(name, urls) {
  const cache = await caches.open(name);
  const pending = [];
  for (const url of urls) if (!(await cache.match(url, { ignoreVary: true }))) pending.push(url);
  const next = async () => {
    for (let url = pending.shift(); url; url = pending.shift()) await store(cache, url);
  };
  await Promise.all([next(), next(), next(), next()]);
}

// Sin skipWaiting: la versión nueva espera a que se cierren las ventanas de la anterior,
// que así conserva sus archivos. Con conexión, al abrir la página siempre llega la última.
self.addEventListener('install', (event) => {
  event.waitUntil(storeAll(SHELL_CACHE, [...PAGES, ...FILES]));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith('wicer-') && k !== SHELL_CACHE && k !== OCR_CACHE).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'prepare-ocr') event.waitUntil(storeAll(OCR_CACHE, OCR_FILES).catch(() => {}));
});

async function openPage(request, url) {
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const cached = async () =>
    (await caches.open(SHELL_CACHE)).match(PAGES.includes(path) ? path : '/', { ignoreVary: true });
  const network = fetch(request, { cache: 'no-cache' });
  network.catch(() => {});
  let timer;
  const slow = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), NAVIGATION_TIMEOUT_MS);
  });
  try {
    return await Promise.race([network, slow]);
  } catch {
    return (await cached()) || network;
  } finally {
    clearTimeout(timer);
  }
}

async function openFile(request, url) {
  const isOcr = url.pathname.startsWith('/ocr/');
  const cache = await caches.open(isOcr ? OCR_CACHE : SHELL_CACHE);
  const hit = await cache.match(request, { ignoreVary: true });
  if (hit) return hit;
  const res = await fetch(request);
  if (isOcr && res.status === 200) await cache.put(request, res.clone()).catch(() => {});
  return res;
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(event.request.mode === 'navigate' ? openPage(event.request, url) : openFile(event.request, url));
});
