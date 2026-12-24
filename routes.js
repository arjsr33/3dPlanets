// Paths are scoped to a parent. No global name lookup or array index is part of a URL.
const SpaceRoutes = (() => {
  function slug (name) {
    return name.normalize('NFKD').toLowerCase()
      .replace(/[ʻ'’]|\p{M}/gu, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  }

  function create () {
    const root = { name: 'Space', href: '#/', children: [] }
    const paths = new Map([[root.href, root]])

    function add (parent, name, options = {}) {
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
    function addSystem (parent, { name, id, bodies, open }) {
      const system = add(parent, name, { id, open })
      const groups = new Map()
      const objects = new Map()
      const moons = new Map()
      const all = add(system, 'All objects', { open, group: 'all' })
      function groupFor (type) {
        if (!groups.has(type)) {
          groups.set(type, add(system, type + 's', { open, group: type }))
        }
        return groups.get(type)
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
        objects.set(body, add(moons.get(body.host), name, { id: routeId, open, body }))
        groupFor('Moon')
      }
      groups.set('all', all)
      return { system, objects, moons, groups }
    }

    function resolve (hash) {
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
          route = paths.get(route === root ? '#/' + id : route.href + '/' + id)
          if (!route) return null
        }
        return route
      } catch {
        return null
      }
    }

    return { root, add, addSystem, resolve }
  }

  function trail (route) {
    const path = []
    for (let node = route; node; node = node.parent) path.unshift(node)
    return path
  }

  return { create, trail, slug }
})()

if (typeof module !== 'undefined') module.exports = SpaceRoutes
