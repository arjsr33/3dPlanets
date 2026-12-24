import type { AtlasNode } from './atlas.ts'
import { Stellar } from './stellar.ts'

// Heliocentric Galactic longitude, latitude and distance in Mpc. NEARGALCAT
// (Karachentsev, Makarov & Kaisina 2013), including its B-band angular sizes.
const LocalGroup = (() => {
  const catalog = 'https://heasarc.gsfc.nasa.gov/W3Browse/catalog/neargalcat.html'
  const jpl = 'https://www.jpl.nasa.gov/images/'
  const swift = 'https://science.nasa.gov/svs/nasa-swift-provides-the-best-ever-uv-view-of-the-nearest-galaxies/'
  const clouds = 'NASA/Swift/S. Immler (Goddard) and M. Siegel (Penn State)'
  const eso = 'https://www.eso.org/public/images/'
  const vst = 'ESO · Acknowledgement: VST/Omegacam Local Group Survey'
  const galaxies = [
    { id: 'mw', name: 'Milky Way', alias: 'Our galaxy', type: 'Barred spiral', size: 190 },
    { id: 'm31', name: 'Andromeda', alias: 'M31 · NGC 224', type: 'Spiral galaxy',
      l: 121.17491, b: -21.57291, mpc: .77, arcmin: 190.55, size: 222,
      photos: [
        ['WISE · Infrared', 'm31', 1, 1.48, 'NASA/JPL-Caltech/UCLA', jpl + 'pia12832-our-neighbor-andromeda/',
          'Warm dust traces rings of star formation around a blue disk of older stars. M32 lies above the center and M110 below.',
          [['Nucleus', .5, .5, 4], ['Dust ring', .595, .566, 3.5], ['M32', .461, .429, 6], ['M110', .459, .615, 6]]],
        ['GALEX · Ultraviolet', 'm31-uv', 1, .94, 'NASA/JPL/California Institute of Technology', jpl + 'pia04921-andromeda-galaxy/',
          'The ultraviolet mosaic highlights hot young stars along the spiral arms. The edge follows the telescope’s individual exposures.']
      ] },
    { id: 'm33', name: 'Triangulum', alias: 'M33 · NGC 598', type: 'Spiral galaxy',
      l: 133.60976, b: -31.33065, mpc: .85, arcmin: 69.18, size: 108,
      photos: [
        ['GALEX · Ultraviolet', 'm33', 1, .99, 'NASA/JPL-Caltech', jpl + 'pia03033-anatomy-of-a-triangulum/',
          'Hot stars formed in the past few hundred million years light up the arms. Compare them with the dust visible in infrared.'],
        ['WISE · Infrared', 'm33-ir', 1, 1.44, 'NASA/JPL/California Institute of Technology', jpl + 'pia13452-wise-spies-a-galactic-neighbor/',
          'The tilted disk of M33 reveals individual star-forming regions. Dust heated by stars shines in infrared.']
      ] },
    { id: 'lmc', name: 'Large Magellanic Cloud', short: 'LMC', alias: 'LMC', type: 'Irregular galaxy',
      l: 280.46521, b: -32.88840, mpc: .05, arcmin: 645.65, size: 97,
      photos: [['Swift · Ultraviolet', 'lmc', .625, .97, clouds, swift,
        'Swift combined 2,200 exposures of this Milky Way satellite. The bright patch at upper left is the Tarantula Nebula.',
        [['Tarantula Nebula', .262, .299, 4]]]] },
    { id: 'smc', name: 'Small Magellanic Cloud', short: 'SMC', alias: 'SMC', type: 'Irregular galaxy',
      l: 302.80838, b: -44.32769, mpc: .06, arcmin: 380.19, size: 72,
      photos: [['Swift · Ultraviolet', 'smc', .818, .95, clouds, swift,
        'Swift combined 656 exposures to reveal roughly a quarter of a million ultraviolet sources in this smaller companion of the Milky Way.']] },
    { id: 'ngc6822', name: 'Barnard’s Galaxy', alias: 'NGC 6822', type: 'Dwarf irregular',
      l: 25.33980, b: -18.39894, mpc: .50, arcmin: 19.05, size: 93,
      photos: [['WFI · Optical', 'ngc6822', .906, 1.28, 'ESO', eso + 'eso0938a/',
        'The loose cloud of blue stars is framed by foreground stars. Hydrogen glows red in large shells around regions of star formation.',
        [['Hydrogen shell', .282, .277, 4]]]] },
    { id: 'ic1613', name: 'IC 1613', alias: 'Caldwell 51', type: 'Dwarf irregular',
      l: 129.73444, b: -60.56185, mpc: .73, arcmin: 19.05, size: 85,
      photos: [['VST · Optical', 'ic1613', .68, 1.18, vst, eso + 'eso1603a/',
        'Very little dust obscures this dwarf galaxy. Look for small pink regions of ionized hydrogen scattered among its stars.']] },
    { id: 'wlm', name: 'WLM', alias: 'Wolf–Lundmark–Melotte', type: 'Dwarf irregular',
      l: 75.86195, b: -73.62428, mpc: .97, arcmin: 11.48, size: 108,
      photos: [['VST · Optical', 'wlm', .742, 1.50, vst, eso + 'eso1610a/',
        'An isolated dwarf near the edge of the Local Group. Its elongated body stands out against more distant background galaxies.']] }
  ]
  function members (sky = Stellar) {
    return galaxies.map(g => {
      const distance = (g.mpc || 0) * 3261563.78
      return { ...g, distance: distance || 0, position: g.mpc ? sky.position(g.l, g.b, distance) : [0, 0, 0] }
    }) as unknown as AtlasNode[]
  }
  return { members, catalog }
})()

export { LocalGroup }
