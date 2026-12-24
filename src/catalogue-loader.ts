import type { Catalogues } from './datasets.ts'

const urls = import.meta.glob<string>('/.generated/*.json', { eager: true, query: '?url', import: 'default' })

type Fields = Omit<Catalogues, 'sloan' | 'flows'> & {
  CosmicCatalog: Catalogues['flows']
  SurveyCatalog: Catalogues['sloan']
}

async function readCatalogue<K extends keyof Fields> (file: string, field: K): Promise<Fields[K]> {
  const response = await fetch(urls['/.generated/' + file + '.json'])
  if (!response.ok) throw new Error(file + ' HTTP ' + response.status)
  const json: Partial<Fields> = await response.json()
  if (!json[field]) throw new Error('Missing ' + field)
  return json[field]
}

// Route registration is synchronous once the required datasets have arrived.
// Keep data identities stable for renderer closures created on the first trip out.
export function catalogueLoader (
  home: string,
  attach: (module: typeof import('./spaceflight.tsx'), catalogues: Catalogues) => void
) {
  const flows: Catalogues['flows'] = { nests: [], paths: [], field: [] }
  const sloan: Catalogues['sloan'] = { clusters: [], voids: [], filaments: [], previews: [], galaxies: 0 }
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
        import('./spaceflight.tsx'),
        readCatalogue('black-holes', 'BlackHoles'),
        readCatalogue('exoplanets', 'Exoplanets'),
        readCatalogue('stellar-surveys', 'StellarSurveys'),
        readCatalogue('virgo-catalog', 'VirgoCatalog')
      ])
      attach(module, { flows, sloan, BlackHoles, Exoplanets, StellarSurveys, VirgoCatalog })
    })]
    const region = path.split('/')[1]
    if (region === 'nearby-superclusters' || region === 'cosmic-web') {
      requests.push(once('flows', async () => {
        Object.assign(flows, await readCatalogue('cosmic-catalog', 'CosmicCatalog'))
      }))
    }
    if (region === 'cosmic-web') {
      requests.push(once('sloan', async () => {
        Object.assign(sloan, await readCatalogue('survey-catalog', 'SurveyCatalog'))
      }))
    }
    if (requests.some(Boolean)) return Promise.all(requests).then(() => {})
  }
  return prepare
}
