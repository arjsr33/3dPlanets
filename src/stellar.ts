import type { AtlasNode, Open } from './atlas.ts'
import type { HostRow, PlanetRow } from './datasets.ts'
import type { Route, Routes } from './routes.ts'

// Coordinates in light-years in the orientation of NASA/JPL PIA10748.
// Galactic north is +Y. Seen from above, l=0 points up and l=90 left.
const Stellar = (() => {
  const centerDistance = 26000
  const parsec = 3.26156378
  const rad = Math.PI / 180
  const aliases: Record<string, string> = {
    'Proxima Cen': 'Proxima Centauri', 'eps Eri': 'Epsilon Eridani', 'tau Cet': 'Tau Ceti',
    '55 Cnc': '55 Cancri', 'KOI-351': 'Kepler-90', '51 Peg': '51 Pegasi', 'eps Ind A': 'Epsilon Indi A'
  }

  function position (longitude: number, latitude: number, distance: number) {
    const plane = distance * Math.cos(latitude * rad)
    return [-plane * Math.sin(longitude * rad), distance * Math.sin(latitude * rad),
      centerDistance - plane * Math.cos(longitude * rad)]
  }

  function color (kelvin: number|null) {
    if (!kelvin) return 0xd4dae5
    if (kelvin < 3200) return 0xff8855
    if (kelvin < 4200) return 0xffac69
    if (kelvin < 5200) return 0xffce92
    if (kelvin < 6100) return 0xffe7bc
    if (kelvin < 7500) return 0xfff7ea
    return 0xabccff
  }

  function planet ([name, period, axis, e, radius, flag]: PlanetRow, mass: number | null) {
    // Kepler's third law in years, AU and solar masses, neglecting planet mass.
    const years = (period ?? 0) / 365.25
    return {
      name, radius, flag, e,
      axis: axis || (mass && years ? Math.cbrt(mass * years * years) : null),
      period: period || (mass && axis ? 365.25 * Math.sqrt(axis ** 3 / mass) : null),
      estimated: !axis && period && mass ? 'axis' : !period && axis && mass ? 'period' : null
    }
  }

  // Synthetic coplanar layout. The archive does not constrain all orbital angles.
  function layout (index: number) {
    return { tilt: 0, node: 0, argument: index * 137.508, mean: index * 73 }
  }

  function searchKey (text: string) {
    return text.toLowerCase().replace(/[^a-z0-9]/g, '')
  }

  function catalogue (rows: HostRow[]): AtlasNode[] {
    return rows.map(([id, l, b, pc, temp, mass, count, planets]) => {
      const name = aliases[id] || id
      const distance = pc * parsec
      const worlds = planets.map(row => {
        const world = planet(row, mass) as AtlasNode
        if (aliases[id] && world.name.startsWith(id + ' ')) {
          world.name = name + world.name.slice(id.length)
        }
        world.search = searchKey(world.name) + ' ' + searchKey(row[0])
        return world
      })
      return {
        id, name, l, b, pc, mass, distance, temp, count, color: color(temp), worlds,
        position: position(l, b, distance),
        search: [searchKey(name), searchKey(id)].join(' ')
      }
    }) as unknown as AtlasNode[]
  }

  // Group planets by the archive's host identifier, including multi-star hosts.
  function register (routes: Routes, galaxy: Route, hosts: AtlasNode[], open: (host:AtlasNode,item:AtlasNode,animate:boolean)=>void) {
    for (const host of hosts) {
      const visit: Open = (route, animate) => open(host, route.target as AtlasNode, animate)
      host.route = routes.add(galaxy, host.name, { open: visit })
      host.star = routes.add(host.route, 'Star', { open: visit, target: host })
      const group = routes.add(host.route, 'Planets', { open: visit, group: 'Planet' })
      for (const world of host.worlds) {
        world.route = routes.add(group, world.name, { open: visit, target: world })
      }
    }
  }

  return { position, centerDistance, parsec, layout, catalogue, register, color, searchKey }
})()

export { Stellar }
