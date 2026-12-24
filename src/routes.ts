export interface Body {
  data: { name: string, type?: string, parent?: string, routeId?: string }
  host?: Body
}
export interface RouteOptions {
  id?: string
  open?: (route: Route, animate: boolean) => void
  expand?: (id?: string) => void
  body?: Body
  host?: Body
  group?: string
  target?: unknown
}
export interface Route extends RouteOptions {
  name: string
  href: string
  children: Route[]
  parent?: Route
}
export type Routes = ReturnType<typeof SpaceRoutes.create>

// Paths are scoped to a parent. No global name lookup or array index is part of a URL.
const SpaceRoutes = (() => {
  function slug (name: string) {
    return name.normalize('NFKD').toLowerCase()
      .replace(/[ʻ'’]|\p{M}/gu, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  }

  function create () {
    const root: Route = { name: 'Space', href: '#/', children: [] }
    const paths = new Map([[root.href, root]])

    function add (parent: Route, name: string, options: RouteOptions = {}): Route {
      const id = slug(options.id || name)
      const href = parent === root ? '#/' + id : parent.href + '/' + id
      if (!id || paths.has(href)) throw new Error('Missing or duplicate space route ' + href)
      const route = { ...options, name, href, parent, children: [] }
      parent.children.push(route)
      paths.set(href, route)
      return route
    }

    // A system supplies its own view handler. A region can contain any number
    // of systems, individual objects or more regions at arbitrary depths.
    function addSystem (parent: Route, { name, id, bodies, open }: {
      name: string, id?: string, bodies: Body[], open: NonNullable<Route['open']>
    }) {
      const system = add(parent, name, { id, open })
      const groups = new Map<string, Route>()
      const objects = new Map<Body, Route>()
      const moons = new Map<Body, Route>()
      const all = add(system, 'All objects', { open, group: 'all' })
      function groupFor (type: string) {
        if (!groups.has(type)) {
          groups.set(type, add(system, type + 's', { open, group: type }))
        }
        return groups.get(type)!
      }
      for (const body of bodies) {
        if (body.host) continue
        const { name, type = 'Planet', routeId } = body.data
        const section = type === 'Star' ? system : groupFor(type)
        objects.set(body, add(section, name, { id: routeId, open, body }))
      }
      for (const body of bodies) {
        if (!body.host) continue
        const host = objects.get(body.host)
        if (!host) throw new Error('Unknown host for ' + body.data.name)
        if (!moons.has(body.host)) {
          moons.set(body.host, add(host, 'Moons', { open, host: body.host }))
        }
        const { name, routeId } = body.data
        objects.set(body, add(moons.get(body.host)!, name, { id: routeId, open, body }))
        groupFor('Moon')
      }
      groups.set('all', all)
      return { system, objects, moons, groups }
    }

    function resolve (hash: string): Route | null {
      if (!hash.startsWith('#/')) return null
      const parts = hash.slice(2).replace(/\/+$/, '').split('/')
      if (parts.length === 1 && !parts[0]) return root
      try {
        const ids = parts.map(part => slug(decodeURIComponent(part)))
        // The original sidebar linked here before the catalogue became global.
        if (ids[0] === 'milky-way' && ids[1] === 'black-holes') ids.shift()
        if (ids.includes('')) return null
        let route = root
        for (const id of ids) {
          // Large catalogues materialize one level at a time, including on a direct visit.
          route.expand?.(id)
          const next = paths.get(route === root ? '#/' + id : route.href + '/' + id)
          if (!next) return null
          route = next
        }
        return route
      } catch {
        return null
      }
    }

    return { root, add, addSystem, resolve }
  }

  function trail (route: Route) {
    const path = []
    for (let node: Route | undefined = route; node; node = node.parent) path.unshift(node)
    return path
  }

  return { create, trail, slug }
})()

export { SpaceRoutes }
