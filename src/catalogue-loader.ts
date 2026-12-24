const urls = import.meta.glob<string>('/.generated/*.json', { eager: true, query: '?url', import: 'default' })

async function readCatalogue (file: string, field: string) {
  const response = await fetch(urls['/.generated/' + file + '.json'])
  if (!response.ok) throw new Error(file + ' HTTP ' + response.status)
  const json = await response.json()
  if (!json[field]) throw new Error('Missing ' + field)
  return json[field]
}

// Route registration is synchronous once the required datasets have arrived.
// Keep data identities stable for renderer closures created on the first trip out.
export function catalogueLoader (
  home: string,
  attach: (module: typeof import('./spaceflight.js'), catalogues: { flows: object, sloan: object }) => void
) {
  const catalogues = { flows: {}, sloan: {} }
  const pending = new Map<string, Promise<void>>()
  const ready = new Set<string>()

  function once (key: string, load: () => Promise<void>) {
    if (ready.has(key)) return
    if (!pending.has(key)) {
      pending.set(key, load().then(() => { ready.add(key) }).finally(() => pending.delete(key)))
    }
    return pending.get(key)
  }

  function prepare (hash: string) {
    let path: string
    try { path = decodeURIComponent(hash).toLowerCase() } catch { return }
    if (path === home || path.startsWith(home + '/')) return
    const requests = [once('atlas', async () => {
      const [module, BlackHoles, Exoplanets, StellarSurveys, VirgoCatalog] = await Promise.all([
        import('./spaceflight.js'),
        readCatalogue('black-holes', 'BlackHoles'),
        readCatalogue('exoplanets', 'Exoplanets'),
        readCatalogue('stellar-surveys', 'StellarSurveys'),
        readCatalogue('virgo-catalog', 'VirgoCatalog')
      ])
      Object.assign(catalogues, { BlackHoles, Exoplanets, StellarSurveys, VirgoCatalog })
      attach(module, catalogues)
    })]
    const region = path.split('/')[1]
    if (region === 'nearby-superclusters' || region === 'cosmic-web') {
      requests.push(once('flows', async () => {
        Object.assign(catalogues.flows, await readCatalogue('cosmic-catalog', 'CosmicCatalog'))
      }))
    }
    if (region === 'cosmic-web') {
      requests.push(once('sloan', async () => {
        Object.assign(catalogues.sloan, await readCatalogue('survey-catalog', 'SurveyCatalog'))
      }))
    }
    if (requests.some(Boolean)) return Promise.all(requests).then(() => {})
  }
  return prepare
}
