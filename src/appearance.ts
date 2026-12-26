import type { BodyData, Specification } from './bodies.ts'

// Display colors approximate visible light under comparable exposure. They are
// not absolute albedos. Preserve local detail from each map independently.
const Appearance = (() => {
  // Target midtone, source luminance (8 bit), contrast, retained local chroma.
  const maps: Record<string, number[]> = {
    Mercury: [0x938d87, 131, 0.91, 0.4],
    Venus: [0xf6e9cb, 195, 0.37, 0.16],
    Mars: [0xb08264, 103, 1.03, 0.42],
    Jupiter: [0xbdb2a7, 164, 1.17, 0.96],
    Saturn: [0xe2cfa7, 201, 0.90, 0.30],
    // Irwin et al. (2024). The visible disks differ much less than the
    // high-contrast Voyager products, especially in the green channel.
    Uranus: [0xa9d8dc, 195, 0.7, 0.36],
    Neptune: [0x8bbfd1, 87, 0.76, 0.10],
    Moon: [0xa6a39f, 144, 1.03, 0.6],
    Phobos: [0x8e7b6e, 156, 0.8, 0],
    Deimos: [0x907d70, 110, 0.77, 0],
    Io: [0xcdba85, 149, 1.05, 0.69],
    Europa: [0xe0d5bd, 190, 1.06, 0.92],
    Ganymede: [0xaca292, 121, 1.05, 0.75],
    Callisto: [0x887f73, 114, 0.98, 0.55],
    Mimas: [0xcacac8, 127, 0.82, 0.25],
    Enceladus: [0xe1e8eb, 155, 0.82, 0.6],
    Tethys: [0xd4d5d1, 110, 0.88, 0.55],
    Dione: [0xc8c8c4, 113, 0.94, 0.66],
    Rhea: [0xbebcb8, 110, 0.9, 0.56],
    Titan: [0xe19e53, 157, 0.58, 0.1],
    Phoebe: [0x7a7b7d, 99, 0.85, 0],
    Ariel: [0xbcbab6, 115, 0.91, 0.45],
    Miranda: [0xaba8a4, 106, 0.93, 0.45],
    Umbriel: [0x736f6e, 113, 0.77, 0.42],
    Titania: [0xa89e95, 112, 0.97, 0.76],
    Oberon: [0x9b9089, 124, 0.88, 0.63],
    Triton: [0xc7bcb5, 178, 0.85, 0.82],
    Charon: [0x99928c, 76, 0.96, 0.92],
    Pluto: [0xb7a69b, 152, 0.96, 0.97],
    Ceres: [0x868585, 100, 1.04, 0.25],
    Vesta: [0xaca69f, 100, 0.9, 0.3],
    Eros: [0xa49180, 142, 0.9, 0.2],
    Bennu: [0x615f5d, 122, 0.84, 0.2],
    Haumea: [0xe4e4df, 100, 0.48, 0.11],
    Makemake: [0xb78871, 172, 0.65, 0.30],
    Eris: [0xeae9e6, 192, 0.36, 0.08]
  }

  // Indicative colors only where the terrain has not been mapped.
  const colors: Record<string, number> = {
    Pallas: 0x827f7e, Juno: 0xa18f7e, Hygiea: 0x686768,
    '67P': 0x706b66, Halley: 0x625d58,
    Amalthea: 0xa65337, Thebe: 0x78564a, Metis: 0x776861, Adrastea: 0x79665c,
    Himalia: 0x716f6c, Elara: 0x706e6b, Pasiphae: 0x796f69, Ananke: 0x805f51,
    Pan: 0xcab7a5, Daphnis: 0xc1b1a2, Atlas: 0xcdbfb2,
    Prometheus: 0xc8c7c1, Pandora: 0xcacdcf, Janus: 0xb7b2ab, Epimetheus: 0xb1aca6,
    Calypso: 0xdfddda, Telesto: 0xdcd9d1, Helene: 0xd6d2ca, Polydeuces: 0xb4ada2,
    Methone: 0xcac7bf, Pallene: 0xcdc8be, Anthe: 0xc6c0b7, Aegaeon: 0xa49d91,
    Proteus: 0x656260, Nereid: 0xa6a5a1,
    Styx: 0xcac9c5, Nix: 0xd0d0cf, Kerberos: 0xcccbc6, Hydra: 0xdbdcda,
    Namaka: 0xc5cad0, Hiʻiaka: 0xdadfe3, Dysnomia: 0x6d6662, 'MK 2': 0x514c49
  }

  // Graykowski & Jewitt (2018), table 3. Broadband B−R constrains a
  // disk-average color even when the shape and geography are unresolved.
  const blueRed: Record<string, number> = {
    Sinope: 1.25, Lysithea: 1.13, Carme: 1.24, Leda: 1.09, Themisto: 1.28,
    Megaclite: 1.26, Taygete: 1.31, Chaldene: 1.32, Harpalyke: 1.12, Kalyke: 1.15,
    Iocaste: 1.24, Erinome: 1.14, Isonoe: 1.31, Praxidike: 1.03, Autonoe: 1.23,
    Thyone: 1.16, Hermippe: 1.22, Callirrhoe: 1.04, Eukelade: 1.29, Cyllene: 1.19,
    Tarvos: 1.13, Ijiraq: 1.40, Albiorix: 1.29, Erriapus: 1.19, Narvi: 1.29,
    Bebhionn: 1.12, Aegir: 1.30, Bergelmir: 1.10, Bestla: 1.32, Fornjot: 1.40,
    Hyrrokkin: 1.23, Tarqeq: 1.37, 'S/2007 S2': 1.37,
    Caliban: 1.28, Sycorax: 1.35, Prospero: 1.32, Setebos: 1.27, Stephano: 1.63,
    Halimede: 1.44
  }
  for (const [name, index] of Object.entries(blueRed)) {
    // Remove the Sun's B−R of 0.99 mag. Split the reflectance ratio about
    // a neutral midtone and approximate display gamma. No surface map implied.
    const ratio = 10 ** (0.4 * (index - 0.99) / (2 * 2.2))
    colors[name] = (Math.round(112 * ratio) << 16) | (112 << 8) | Math.round(112 / ratio)
  }

  // Karkoschka (2001), table IV. Prolate fits for Uranus's inner moons.
  const uranian: Record<string, number[]> = {
    Cordelia: [25, 18], Ophelia: [27, 19], Bianca: [32, 23], Cressida: [46, 37],
    Desdemona: [45, 27], Juliet: [75, 37], Portia: [78, 63], Rosalind: [36, 36],
    Belinda: [64, 32], Perdita: [15, 15], Puck: [81, 81]
  }
  // Karkoschka (2003), ellipsoids fitted to Voyager 2 images.
  const neptunian: Record<string, number[]> = {
    Naiad: [48, 30, 26], Thalassa: [54, 50, 26], Despina: [90, 74, 64],
    Galatea: [102, 92, 72], Larissa: [108, 102, 84]
  }

  // Triaxial radii (long equator, short equator, pole), km.
  // https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/pck00011.tpc
  const radii: Record<string, number[]> = {
    Io: [1829.4, 1819.4, 1815.7], Europa: [1562.6, 1560.3, 1559.5],
    Amalthea: [125, 73, 64], Thebe: [58, 49, 42], Adrastea: [10, 8, 7], Metis: [30, 20, 17],
    Enceladus: [256.6, 251.4, 248.3], Tethys: [538.4, 528.3, 526.3],
    Dione: [563.4, 561.3, 559.6], Rhea: [765, 763.1, 762.4],
    Titan: [2575.15, 2574.78, 2574.47], Iapetus: [745.7, 745.7, 712.1],
    Phoebe: [109.4, 108.5, 101.8], Janus: [101.7, 93, 76.3], Epimetheus: [64.9, 57.3, 53],
    Helene: [22.5, 19.6, 13.3], Telesto: [16.3, 11.8, 9.8], Calypso: [15.3, 9.3, 6.3],
    Atlas: [20.5, 17.8, 9.4], Prometheus: [68.2, 41.6, 28.2], Pandora: [52.2, 40.8, 31.5],
    Pan: [17.2, 15.4, 10.4], Methone: [1.94, 1.29, 1.21], Pallene: [2.88, 2.08, 1.8],
    Polydeuces: [1.5, 1.2, 1], Daphnis: [4.6, 4.5, 2.8], Aegaeon: [0.7, 0.25, 0.2],
    Ariel: [581.1, 577.9, 577.7], Miranda: [240.4, 234.2, 232.9], Proteus: [218, 208, 201]
  }
  for (const [name, [a, b]] of Object.entries(uranian)) {
    radii[name] = [a, b, b]
    colors[name] = 0x716c69
  }
  for (const [name, axes] of Object.entries(neptunian)) {
    radii[name] = axes
    colors[name] = 0x696866
  }

  const models = new Set([
    'Vesta', 'Bennu', 'Eros', 'Haumea', 'Makemake', 'Hyperion', 'Mimas',
    'Phobos', 'Deimos', '67P', 'Pallas', 'Hygiea', 'Juno'
  ])
  const partial = new Set(['Pluto', 'Charon', 'Triton', 'Ariel', 'Umbriel', 'Titania', 'Oberon', 'Miranda', 'Phoebe'])
  const shapeOnly = new Set(['67P', 'Pallas', 'Juno', 'Hygiea'])
  const reconstructed = new Set(['Haumea', 'Makemake', 'Eris'])
  const ridges = new Set(['Pan', 'Atlas', 'Daphnis'])

  // A stable seed gives unidentified rocks different silhouettes without
  // suggesting that orbital inclination predicts composition or color.
  function seedFor (name: string) {
    let state = 2166136261
    for (const char of name) state = Math.imul(state ^ char.charCodeAt(0), 16777619)
    return (state >>> 0) / 4294967296
  }

  function description (data: Specification, procedural: boolean, unknown: boolean, photometry: boolean) {
    const { name } = data
    if (name === 'Jupiter') return 'Simulated weather · use Clouds to change speed'
    if (name === 'Titan') return 'Cassini · visible-light haze'
    if (unknown) return 'Unresolved · illustrative shape and color'
    if (photometry) return 'Estimated color · illustrative shape'
    if (shapeOnly.has(name)) return 'Reconstructed shape · illustrative terrain'
    if (procedural && radii[name]) return 'Estimated axes · illustrative terrain'
    if (procedural || reconstructed.has(name)) return 'Illustrative surface'
    if (partial.has(name)) return 'Partial map · incomplete coverage'
    if (name === 'Phobos' || name === 'Deimos') return 'Spacecraft map · estimated color'
    return data.type ? 'Mapped surface · approximate color' : 'Visible-light approximation'
  }

  function apply<T extends Specification> (data: T): T & BodyData {
    const { name } = data
    const seed = seedFor(name)
    const model = models.has(name)
    const procedural = !maps[name] && !['Iapetus', 'Hyperion', 'Earth'].includes(name)
    const unknown = procedural && !colors[name]
    const photometry = name in blueRed || ['Himalia', 'Elara', 'Pasiphae', 'Ananke'].includes(name)
    const color = maps[name]?.[0] ?? colors[name] ?? (unknown ? 0x807972 : data.color ?? 0x807972)
    // Packed models already include their axis ratios.
    if (model) {
      data.equatorial = data.polar = data.depth = 1
    } else if (radii[name]) {
      const [a, b, c] = radii[name]
      data.equatorial = a
      data.polar = c
      data.depth = b / a
    } else if (unknown || photometry) {
      data.depth = 0.76 + 0.2 * seed
      data.polar = 0.54 + 0.21 * seedFor(name + ' pole')
    }
    const ridge = ridges.has(name)
    const surface = description(data, procedural, unknown, photometry)
    return Object.assign(data, {
      model, procedural, color, surface,
      look: {
        seed, ridge, unknown, levels: maps[name]?.slice(1),
        dimensions: radii[name]?.map(r => Number((r * 2).toFixed(2))).join(' × ')
      }
    })
  }

  const nasa = 'https://science.nasa.gov/'
  const naif = 'https://naif.jpl.nasa.gov/pub/naif/'
  const projects: Record<string, [string, number]> = {
    Pallas: ['Marsset et al. (2020)', 4395],
    Juno: ['Viikinkoski et al. (2015)', 786],
    Hygiea: ['Vernazza et al. (2020)', 4392]
  }

  function sources (data: BodyData) {
    const { name, type, look } = data
    const links = []
    if (blueRed[name]) return [['B−R photometry · Graykowski & Jewitt (2018)', 'https://arxiv.org/abs/1803.01907']]
    if (uranian[name]) return [['Hubble photometry · Karkoschka (2001)', 'https://doi.org/10.1006/icar.2001.6596']]
    if (neptunian[name]) return [['Voyager 2 shapes · Karkoschka (2003)', 'https://doi.org/10.1016/S0019-1035(03)00002-2']]
    if (data.parent === 'Jupiter' && data.procedural && !look.unknown) {
      links.push(['Jovian moon colors', 'https://link.springer.com/article/10.1007/s11214-025-01263-6'])
    }
    const scope = ['Solar System Scope', 'https://www.solarsystemscope.com/textures/']
    if (name === 'Titan') {
      return [
        ['Cassini visible light', nasa + 'photojournal/hazy-all-over/'],
        ['938 nm mosaic · NASA/JPL-Caltech/Univ. Arizona', nasa + 'resource/titan-mosaic-the-surface-under-the-haze/']
      ]
    }
    if (name === 'Phoebe') return [['Cassini · NASA/JPL/Space Science Institute', nasa + 'photojournal/map-of-phoebe-december-2005/']]
    if (projects[name]) {
      const [author, id] = projects[name]
      return [[author + ' · DAMIT', 'https://astro.troja.mff.cuni.cz/projects/damit/asteroid_models/view/' + id]]
    }
    if (['Phobos', 'Deimos', '67P'].includes(name)) {
      links.push(['Shape · Rosetta SPICE archive', naif + 'ROSETTA/kernels/dsk/'])
      if (name === 'Phobos') links.push(['Mars Express · DLR / USGS', 'https://astrogeology.usgs.gov/search/map/phobos_mars_express_src_global_mosaic_12m'])
      if (name === 'Deimos') links.push(['Viking · Caltech/JPL/USGS', 'https://space.jpl.nasa.gov/tmaps/mars.html'])
      if (name === '67P') links.push(['Rosetta colors', 'https://blogs.esa.int/rosetta/2014/12/12/comet-67pc-g-in-living-colour/index.html'])
      return links
    }
    if (!type || name === 'Moon') links.push(scope)
    else if (!data.procedural) links.push(['NASA VTAD model', nasa + 'resource/' + name.toLowerCase() + '-3d-model/'])
    if (name === 'Jupiter') links.push(
      ['Storm texture · NASA/JPL Galileo', nasa + 'photojournal/mosaic-of-jupiters-great-red-spot-in-the-near-infrared/'],
      ['Voyager & Hubble jets', 'https://britastro.org/jupiter/guide/P2_Jetstreams.pdf'],
      ['Hubble winds', nasa + 'asset/hubble/winds-in-jupiters-great-red-spot/'],
      ['Circulation · Rogers (2008)', 'https://britastro.org/jupiter/JBAA-118-1_GRS-paper.pdf']
    )
    if (name === 'Neptune' || name === 'Uranus') links.push(['Oxford color study', 'https://www.physics.ox.ac.uk/news/true-colours-neptune-and-uranus'])
    if (name === 'Haumea') links.push(['Ring · Ortiz et al. (2017)', 'https://www.nature.com/articles/nature24051'])
    if (type === 'Dwarf planet') links.push(['NASA observations', nasa + 'dwarf-planets/' + name.toLowerCase() + '/'])
    if (look.ridge) links.push(['Cassini ring moons', nasa + 'missions/cassini/cassini-finds-saturns-rings-coat-tiny-moons/'])
    if (radii[name]) links.push(['JPL radii', naif + 'generic_kernels/pck/pck00011.tpc'])
    if (data.parent === 'Pluto') links.push(['New Horizons', nasa + 'dwarf-planets/pluto/moons/'])
    if (name === 'Halley') links.push(['NASA · Halley', nasa + 'solar-system/comets/1p-halley/'])
    return links
  }

  return { apply, sources }
})()

export { Appearance }
