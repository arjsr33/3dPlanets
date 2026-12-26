/// <reference lib="webworker" />

// The compiler injects the release identifier. Scope cache names by site
// path as several Pages projects can share one origin.
declare const revision: string
declare const shell: string[]
const worker = self as unknown as ServiceWorkerGlobalScope
const scope = worker.registration.scope
const prefix = 'cosmos3d:' + scope + ':'
const store = prefix + revision
const origin = new URL(scope)
worker.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(store)
    await cache.addAll(shell.map(name => new Request(new URL(name, scope), { cache: 'reload' })))
  })())
})

worker.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await worker.clients.claim()
    try {
      for (const name of await caches.keys()) {
        if ((name.startsWith(prefix) || name.startsWith('3dspace:' + scope + ':')) && name !== store) await caches.delete(name)
      }
    } catch { /* Browser storage may be disabled. */ }
  })())
})

// Fetch navigation online first. The installed release is an offline fallback.
worker.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET' || !request.url.startsWith(scope) || request.headers.has('Range')) return
  const relative = request.url.slice(scope.length)
  if (request.cache === 'no-store') return
  const url = new URL(request.url)
  if (request.mode === 'navigate' && (url.pathname === origin.pathname || url.pathname === origin.pathname + 'index.html')) {
    event.respondWith(fetch(request).catch(async () =>
      (await caches.open(store)).match(new URL('index.html', scope)).then(r => r || Response.error())))
    return
  }
  if (shell.includes(relative) && relative !== 'index.html') {
    // Precache uses a synthetic request. A browser module fetch may include
    // Origin even on the same host. Only these build-listed static files are
    // identical for every client, regardless of the server's Vary header.
    event.respondWith(caches.match(request, { cacheName: store, ignoreVary: true }).then(r => r || fetch(request), () => fetch(request)))
    return
  }
  // The search worker already retains its own catalogue in IndexedDB.
  if (/^assets\/(nearby|deep)-.*\.json$/.test(relative)) return
  if (!/^api\/entry-[a-f0-9]{32}\.bin$/.test(relative) &&
      !/^(?:assets|textures)\/[\w./%-]+\.(?:bin|json|webp|png|jpg)(?:\?v=17)?$/i.test(relative)) return
  event.respondWith((async () => {
    let storage: Cache | undefined
    try {
      storage = await caches.open(store)
      if (request.cache !== 'reload' && request.cache !== 'no-cache') {
        const saved = await storage.match(request)
        if (saved) return saved
      }
    } catch { /* Use the network when storage isn't available. */ }
    const response = await fetch(request)
    if (storage && response.status === 200 && response.type === 'basic' &&
        !/no-store/i.test(response.headers.get('cache-control') || '')) {
      event.waitUntil(storage.put(request, response.clone()).catch(() => {}))
    }
    return response
  })())
})

export {}
