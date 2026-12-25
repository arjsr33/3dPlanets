/// <reference lib="webworker" />

// The compiler injects the release identifier. Scope cache names by site
// path as several Pages projects can share one origin.
declare const revision: string
const worker = self as unknown as ServiceWorkerGlobalScope
const scope = worker.registration.scope
const prefix = '3dspace:' + scope + ':'
const store = prefix + revision

worker.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await worker.clients.claim()
    try {
      for (const name of await caches.keys()) {
        if (name.startsWith(prefix) && name !== store) await caches.delete(name)
      }
    } catch { /* Browser storage may be disabled. */ }
  })())
})

// Cache on first use only. Keep HTML, application code, search requests,
// partial responses and third-party astronomy services out of this cache.
worker.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET' || !request.url.startsWith(scope) || request.headers.has('Range')) return
  const relative = request.url.slice(scope.length)
  if (!/^api\/entry-[a-f0-9]{32}\.bin$/.test(relative) &&
      !/^(?:assets|textures)\/[\w./%-]+\.(?:bin|json|webp|png|jpg)(?:\?v=17)?$/i.test(relative)) return
  if (request.cache === 'no-store') return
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
