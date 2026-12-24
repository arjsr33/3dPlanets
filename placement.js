// Each report describes the inputs used by the renderer, before display scaling.
// Keep calculations in the orbit/catalogue modules so snapshots use the same model.
const Placement = (() => {
  const sky = typeof module === 'undefined' ? Stellar : require('./stellar')
  const starSource = typeof module === 'undefined' ? surveySource : require('./distant-stars').source
  const kernel = typeof module === 'undefined' ? Ephemeris : require('./ephemeris')
  const jpl = 'https://ssd.jpl.nasa.gov/'
  const de440 = ['JPL · DE440 ephemeris', jpl + 'doc/de440_de441.html']
  const planets = ['JPL · Planetary elements, Table 1', jpl + 'planets/approx_pos.html']
  const horizons = ['JPL Horizons · Precision ephemerides', jpl + 'horizons/']
  const satellites = ['JPL · Satellite mean elements', jpl + 'sats/elem/']
  const archive = ['NASA Exoplanet Archive · PSCompPars', 'https://exoplanetarchive.ipac.caltech.edu/docs/API_PS_columns.html']
  const galactic = ['Galactic coordinates · Astropy', 'https://docs.astropy.org/en/stable/api/astropy.coordinates.Galactic.html']
  const nearby = ['HEASARC · NEARGALCAT', 'https://heasarc.gsfc.nasa.gov/W3Browse/catalog/neargalcat.html']
  const vizier = 'https://cdsarc.cds.unistra.fr/viz-bin/cat/J/'
  const virgo = ['Kourkchi & Tully · Nearby groups', vizier + 'ApJ/843/16']
  const nests = ['Tully · 2MASS groups', vizier + 'AJ/149/171']
  const basins = ['Cosmicflows-4 · Table A1', 'https://arxiv.org/abs/2305.02339']
  const dr8 = ['Tempel et al. · DR8 groups', vizier + 'A%2BA/540/A106']
  const structure = {
    scl: ['Liivamägi et al. · DR8 superclusters', vizier + 'A%2BA/539/A80'],
    filament: ['Tempel et al. · Filaments', 'https://arxiv.org/abs/1308.2533'],
    void: ['VAST · DR7 VoidFinder', 'https://zenodo.org/records/11043278']
  }
  const smallIds = { Ceres: 1, Pluto: 134340, Haumea: 136108, Makemake: 136472, Eris: 136199,
    Vesta: 4, Pallas: 2, Hygiea: 10, Juno: 3, Eros: 433, Bennu: 101955, Halley: '1P', '67P': '67P' }
  const num = x => String(Number(x.toPrecision(7)))
  const vector = xyz => '(' + xyz.map(num).join(', ') + ')'
  const julian = ms => ms / 86400000 + 2440587.5
  const galacticMath = 'With longitude ℓ, latitude b and distance d, set p = d cos b. The map uses (−p sin ℓ, d sin b, −p cos ℓ) from the Sun, then adds 26,000 ly along Z to put the Galactic center at the origin.'
  const hUnits = 'One h⁻¹ Mpc converts to 3.261564 / 0.75 million light-years here. Different catalogues assume slightly different cosmologies.'

  function report (method, rows, notes, sources) {
    return { method, rows: rows.filter(Boolean), notes: notes.filter(Boolean), sources: sources.filter(Boolean) }
  }

  function orbitSource (data) {
    if (!data.parent) {
      if (!data.elements) return planets
      const id = smallIds[data.name]
      if (!id) throw new Error('Missing SBDB designation for ' + data.name)
      return ['JPL · SBDB ' + id, jpl + 'tools/sbdb_lookup.html#/?sstr=' + id]
    }
    if (data.name === 'S/2009 S1') return ['Cassini · IAUC 9091', 'https://tamkin3.eps.harvard.edu/iauc/09000/09091.html']
    if (data.parent === 'Haumea') return ['Ragozzine & Brown · Table 2', 'https://web.gps.caltech.edu/~mbrown/papers/ps/darin_orbits.pdf']
    if (data.parent === 'Eris') return ['Holler et al. · Table 2', 'https://ntrs.nasa.gov/citations/20210012932']
    if (data.parent === 'Makemake') return ['Bamberger et al. · Preliminary solution', 'https://arxiv.org/abs/2509.05880']
    return satellites
  }

  function solar (body, epoch, compact, table) {
    const { data, orbit: o, days } = body
    if (!o) return report('Reference point', [['Heliocentric XYZ', '(0, 0, 0) AU'], ['Galactic map', '(0, 0, 26000) ly']],
      ['The planets use a Sun-centered frame. The Sun’s motion about the Solar System barycenter is omitted. Its radius on screen is enlarged.'], [planets, horizons])
    const moon = !!data.parent
    const main = !data.elements
    const ring = data.name === 'S/2009 S1'
    const assumed = ring || data.name === 'MK 2'
    const unit = moon ? ' km' : ' AU'
    const start = o.epochJD ?? julian(epoch)
    const now = julian(epoch) + days
    const exact = kernel.sample(table, body, epoch)
    if (exact) {
      const source = [de440, ['NAIF · Planetary kernels', 'https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/'],
        ['USNO · Time offsets', 'https://maia.usno.navy.mil/ser7/tai-utc.dat'], orbitSource(data), horizons]
      return report('DE440', [
        ['Origin', data.parent || 'Sun'], ['Reference plane', 'J2000 ecliptic'],
        ['Body clock · UTC', 'JD ' + now.toFixed(6)],
        ['Ephemeris date', 'JD ' + kernel.dynamicalDate(now).toFixed(6)],
        ['Model XYZ', vector([exact[0], -exact[2], exact[1]]) + unit],
        ['Radial distance', num(Math.hypot(...exact)) + unit]
      ], [
        moon ? 'We subtract Earth’s position from the Moon’s.' : data.name === 'Earth'
          ? 'We recover Earth’s center from the Earth–Moon barycenter by subtracting the Moon’s mass fraction times the Earth-to-Moon vector.'
          : 'The marker uses the planet system’s barycenter relative to the Sun. Moons can shift it from the planet’s center.',
        'We sample JPL DE440 in short intervals. Within each interval, x = 2(t − start)/duration − 1. Each coordinate is a sum of Chebyshev terms cₖ cos(k arccos x), with coefficients stored at single precision.',
        'Snapshot when Info opened. The clock includes individual speed adjustments. From 1972 we approximate TDB with UTC + leap-table offset + 32.184 s, holding the last known offset fixed. Earlier dates use UTC directly.',
        'The orbit line is an approximate ellipse and can differ from the marker. ' + (compact ? 'Compact spacing rescales the vector by display axis / physical axis.' : 'True distances preserves orbital distance ratios within this system.') + ' Bodies are enlarged.'
      ], source)
    }
    const position = o.position(days)
    const mean = ((o.mean + (now - start) * 360 / o.period) % 360 + 360) % 360
    return report(assumed ? 'Assumed phase' : moon ? 'Mean orbit' : 'Kepler model', [
      ['Origin', data.parent || 'Sun'], ['Reference plane', data.plane || 'J2000 ecliptic'],
      ['Element epoch', 'JD ' + start.toFixed(5)], ['Body clock', 'JD ' + now.toFixed(5)],
      ['Model XYZ', vector([position[0], -position[2], position[1]]) + unit],
      ['Radial distance', num(Math.hypot(...position)) + unit],
      ['Axis a · eccentricity e', num(o.a) + unit + ' · ' + num(o.e)],
      ['Inclination i · node Ω', num(o.tilt) + '° · ' + num(o.node) + '°'],
      ['Periapsis ω · initial M₀', num(o.argument) + '° · ' + num(o.mean) + '°'],
      ['Period P · current M', num(o.period) + ' d · ' + num(mean) + '°']
    ], [
      data.name === 'Earth' && 'The orbital marker represents the Earth–Moon barycenter.',
      main && 'JPL Table 1 fits each element as its J2000 value plus a rate times Julian centuries to the chosen date. M₀ = L − ϖ and ω = ϖ − Ω. The fit covers 1800–2050.',
      ring && 'We use the observed ring radius as a circular orbit. P = 2π√(a³/GM), with Saturn’s GM = 37,931,206.23 km³/s². The initial phase is arbitrary.',
      data.name === 'MK 2' && 'The preliminary fit supplies a and P. We assume a circular local plane and zero starting phase.',
      moon && 'We align the local reference planes for comparison. Precession and perturbations can shift the true direction and phase substantially.',
      'Snapshot when Info opened. Body clocks include speed changes. The start time uses UTC as an approximation to TDB. The ellipse stays fixed as time advances.',
      'For elapsed days Δt since the element epoch, M = M₀ + 2πΔt/P. Solve E − e sin E = M in radians. Rotate (a(cos E − e), a√(1 − e²) sin E, 0) by ω about Z, i about X, then Ω about Z.',
      (compact ? 'Compact mode rescales the orbit for visibility.' : 'True distances uses a common scale within this system.') + ' Body sizes are exaggerated. Use Horizons for precise positions.'
    ], [orbitSource(data), ring && ['JPL · Saturn GM', jpl + 'sats/phys_par/'], horizons])
  }

  function overview (loaded) {
    return report(loaded ? 'DE440 & orbits' : 'Orbit guides', [], [
      loaded ? 'The planet markers, Pluto and Earth’s Moon use JPL DE440 from 1800 through 2050. Orbit lines, other objects and dates outside this interval use simplified ellipses.' :
        'Markers use approximate orbital elements until JPL DE440 data is available.',
      'Choose Info on a body for its orbital inputs, model coordinates and sources. True distances preserves ratios between orbital distances within each system. Compact mode changes the axes.',
      'The belts are illustrative samples. Main-belt axes span 2.1–3.3 AU with gaps near 2.50, 2.82 and 3.28 AU. Kuiper Belt axes span 30–50 AU. Their angular speeds scale as 1 / √(a³).',
      'Trojan particles follow Jupiter’s longitude plus or minus 60° with a spread of up to 0.48 radians. Background stars are scenery.'
    ], [de440, planets, satellites, ['NASA · Asteroids', 'https://science.nasa.gov/solar-system/asteroids/facts/'],
      ['NASA · Kuiper Belt', 'https://science.nasa.gov/solar-system/kuiper-belt/facts/'],
      ['Explore with NASA’s Eyes', 'https://eyes.nasa.gov/apps/solar-system/#/home']])
  }


  function coordinates (item) {
    const [l, b] = item.lb || [item.l, item.b]
    const rows = []
    if (item.ra != null) rows.push(['J2000 RA · Dec', num(item.ra) + '° · ' + num(item.dec) + '°'])
    if (l != null) rows.push(['Galactic ℓ · b', num(l) + '° · ' + num(b) + '°'])
    if (item.position) {
      const d = item.region?.distance || item.distance
      if (d) rows.push(['Map distance', num(d) + ' ly'])
      rows.push(['Map XYZ · ly', vector(item.position)])
    }
    return rows
  }

  function system (host, target) {
    if (!host) return report('Catalogue & model', [['Sun · ly', '(0, 0, 26000)'], ['Sagittarius A* · ly', '(0, 0, 0)']], [
      galacticMath, 'Clickable hosts use the archive’s Galactic coordinates and distances. We hold these positions fixed.',
      'The spiral disk is a NASA illustration. The Sun sits 19.2% of its width from center. Scenery samples radius R√u and uniform azimuth, with a thicker central bulge. Here u is uniform from 0 to 1.'
    ], [archive, galactic, ['JPL · Milky Way illustration', 'https://www.jpl.nasa.gov/images/pia10748-our-milky-way-gets-a-makeover-artist-concept/']])
    const world = target && target !== host
    const rows = [['Archive host', host.id], ['Distance', num(host.pc) + ' pc'], ...coordinates(host)]
    const notes = ['The host distance is sy_dist × 3.26156378 light-years per parsec.', galacticMath]
    if (target !== host) {
      if (world) {
        const index = host.worlds.indexOf(target) + 1
        const angles = sky.layout(index)
        rows.push(['Planet index', String(index)], ['Illustrative ω · M₀', num(angles.argument % 360) + '° · ' + num(angles.mean % 360) + '°'])
        if (target.estimated) rows.push(['Estimated value', target.estimated === 'axis' ? num(target.axis) + ' AU' : num(target.period) + ' days'])
        if (!target.axis || !target.period) notes.push('The missing orbit cannot be recovered. This marker uses display spacing and a fixed phase when the period is unknown.')
      }
      if (host.mass) rows.push(['Host mass', num(host.mass) + ' M☉'])
      notes.push('For a missing axis or period we use a³ = M★ P² in AU, solar masses and years when possible. Unknown eccentricity defaults to zero.',
        'Orbital planes and phases are illustrative. For planet k, starting at 1 in catalogue order, we use ω = k × 137.508° and M₀ = k × 73°, then solve Kepler’s equation.',
        'Screen spacing blends 68% normalized log distance with 32% relative orbit rank. Equal or unknown scales use rank alone.')
    }
    return report(world ? 'Illustrative orbit' : 'Host catalogue', rows, notes,
      [['NASA · ' + host.id, 'https://exoplanetarchive.ipac.caltech.edu/overview/' + encodeURIComponent(host.id)], archive, galactic])
  }

  const blackHoleSources = {
    'Gaia DR4': 'https://arxiv.org/abs/2612.04279',
    CatNoir: 'https://catnoir.iag.usp.br/',
    XRB: 'https://github.com/LauraOlivera/x-ray-binary-catalog',
    'van den Bosch': 'https://github.com/remco-space/Black-Hole-Mass-compilation'
  }
  const weights = 'For missing Milky Way depths we use up to five closest grade A/B X-ray binary sightlines. With angular separation θ in degrees, w = 1/√(θ² + 0.5²) and d = Σ(wdᵢ)/Σw. This is a visual estimate. Angular neighbors can be far apart in space.'
  function hole (b) {
    if (!b) return report('Mixed distances', [], [weights, galacticMath, 'Events without sky coordinates remain unplaced.'],
      [['X-ray binary catalogue', blackHoleSources.XRB], galactic])
    if (b.kind === 'Merger') return report('Unplaced', [['Event', b.name]], [
      'The event summary supplies no unique sightline. Luminosity distance alone cannot define a 3D location. No marker is drawn.'
    ], [[b.source, 'https://gwosc.org/eventapi/html/' + b.source + '/' + b.name + '/v' + b.version + '/']])
    const central = b.image === 'sagittarius-a'
    const method = central ? 'Map origin' : b.contributors ? 'Estimated depth' : b.proxy ? 'Host distance' : 'Catalogue'
    const rows = coordinates(b)
    const sources = [[b.source, blackHoleSources[b.source]], galactic]
    if (central) sources.unshift(['ESO · Sagittarius A*', 'https://www.eso.org/public/news/eso2208/'])
    if (b.sesame) sources.push(['CDS · Host coordinates', 'https://cds.unistra.fr/cgi-bin/nph-sesame/-oxp/SNV?' + encodeURIComponent(b.sesame)])
    if (b.name === 'Cygnus X-1') sources.push(['Miller-Jones et al.', 'https://arxiv.org/abs/2102.09091'])
    if (b.name === 'OGLE-2011-BLG-0462') sources.push(['Sahu et al.', 'https://arxiv.org/abs/2503.07820'])
    if (b.contributors) {
      sources.push(['Distance donors · XRB', blackHoleSources.XRB])
      for (const n of b.contributors) rows.push([n.name, n.pc + ' pc · ' + n.angle.toFixed(2) + '° · ' + (100 * n.fraction).toFixed(1) + '%'])
    }
    return report(method, rows, [
      central && 'We center the map on Sagittarius A* at a rounded 26,000 ly and align its direction with ℓ = b = 0°. This omits the Sun’s small height above the plane and the radio source’s slight angular offset.',
      b.proxy && 'The host supplies the full radial distance. We assume zero offset in depth within the host.',
      b.contributors && weights + ' Rows show distance, angle and normalized weight. The result rounds to ' + b.pc + ' pc.',
      b.source === 'Gaia DR4' && 'Distance in parsecs = 1000 / (parallax − tentative bias) in milliarcseconds. Inversion can amplify errors.',
      !central && 'We use ' + b.pc + ' pc × 3.26156378 ly/pc. Galaxy group views can place this host at a different shared distance.',
      galacticMath
    ], sources)
  }


  function geometry (item) {
    if (item.survey) {
      const rows = item.xyz ? [[item.label + ' · h⁻¹ Mpc', vector(item.xyz.map(n => n / 100))], ...coordinates(item)] : []
      return report('Comoving map', rows, [
        'The Sloan atlas stores positions in 0.01 h⁻¹ Mpc along (−Galactic Y, Galactic Z, −Galactic X) relative to the Sun. ' + hUnits,
        'Markers indicate a supercluster mass center, a location along a filament, or the center of a void’s largest empty sphere. Lines connect samples on the same filament. The survey covers part of the sky.',
        item.kind === 'scl' && 'Nearby groups are ranked by richness within the larger of 8 h⁻¹ Mpc and half the diameter. The nearest group fills in when the search is empty. Proximity does not confirm membership.'
      ], item.kind ? [structure[item.kind], item.kind === 'scl' && dr8] : [...Object.values(structure), dr8])
    }
    return report('Flow model', item.anchor ? [['Supergalactic · h⁻¹ Mpc', vector(item.anchor)], ...coordinates(item)] : [], [
      'Each basin marker uses the published supergalactic attractor. A rotation into Galactic axes gives its viewing direction. Group membership uses the nearest cell of the 128³ velocity grid.',
      'The curves integrate the reconstructed flow with midpoint steps of 3 h⁻¹ Mpc. The basin boundaries depend on the reconstruction. ' + hUnits
    ], [basins, nests, ['Supergalactic axes · Astropy', 'https://docs.astropy.org/en/stable/api/astropy.coordinates.Supergalactic.html']])
  }

  function cosmos (mode, item) {
    if (mode === 'web') return geometry(item)
    if (mode === 'record' || mode === 'holes') return hole(item)
    if (mode === 'horizon') {
      const map = item.view.skyMap
      return report(map ? 'Sky projection' : 'Cosmology', [
        ['H₀', '67.66 km/s/Mpc'], ['Matter density Ωₘ', '0.30966'], ['Last scattering z*', '1089.92']
      ], [
        'Present-day comoving radius D(z) = c ∫₀ᶻ dz′/H(z′) in flat Planck18 cosmology with radiation and neutrinos. At z* this gives 45.28 billion ly. As z approaches infinity it gives 46.20 billion ly. The outer limit is observer dependent.',
        !map && '125,000 SDSS DR16Q quasars were sampled without replacement from 0 < z ≤ 7.1. We rotate each J2000 direction into Galactic axes, multiply by D(z) and round each coordinate to a million ly. Survey gaps are not cosmic voids.',
        'The temperature map uses Galactic coordinates on the last-scattering sky. We interpolate Planck SMICA HEALPix samples at NSIDE 512 onto a 3072 × 1536 grid. A pixel value v encodes (v − 128) × 3 µK.',
        map && 'In the equal-area Mollweide projection, solve 2θ + sin 2θ = π sin b. Relative to the view center, x = −ℓ cos θ / π and y = sin θ in units of half-width and half-height. North is up at center.'
      ], [['Astropy · Planck18', 'https://docs.astropy.org/en/stable/api/astropy.cosmology.realizations.Planck18.html'],
        ['Planck · Cosmological parameters', 'https://arxiv.org/abs/1807.06209'],
        ['ESA · Planck 2018 SMICA', 'https://irsa.ipac.caltech.edu/data/Planck/release_3/all-sky-maps/matrix_cmb.html'],
        !map && ['SDSS · Quasar catalogue', 'https://www.sdss4.org/dr17/algorithms/qso_catalog']])
    }
    if (mode === 'stellar') {
      return report('Projected sky', [...coordinates(item), ['Host distance', num(item.galaxy.distance) + ' ly']], [
        'Each star has a survey direction. Tangent-plane registration maps it to normalized image coordinates (u, v), then to pixel (u × width, v × height). The host supplies the distance scale. Individual depths are unknown.',
        item.kind === 'B' && 'In close-up the two stars move on opposite circles about the barycenter. Radii are aq/(1 + q) and a/(1 + q) for separation a. ' +
          (item.survey === 'cb1' ? 'The fitted mass ratio q is about 0.41.' : 'We assume q = 0.75.') + ' Starting phase is illustrative.'
      ], [starSource(item), nearby])
    }
    if (mode === 'group' || mode === 'super') return report('Catalogue map', [], [
      galacticMath, mode === 'group' ? 'Local Group positions use individual distances. One Mpc is 3.261564 million ly. Galaxy images are enlarged for selection.' :
        'Groups use published distances. Members share the distance to their group center because individual distance errors can exceed the group size.'
    ], [mode === 'group' ? nearby : virgo, galactic])
    const group = item.region || item
    const source = group.sloan ? dr8 : group.nest ? nests : item.region || mode === 'cluster' ? virgo : nearby
    const shared = !!item.region
    return report(shared ? 'Group distance' : 'Catalogue', [
      ...coordinates(item), item.pgc && ['PGC', String(item.pgc)],
      group.nest && ['2MASS nest', String(group.nest)],
      shared && ['Depth from', group.name],
      group.error && ['Group distance error', '±' + group.error + '%'],
      shared && item.error && ['Individual estimate', num(item.distance) + ' ly ± ' + item.error + '%']
    ], [
      shared && 'We retain the individual sky direction and set radial distance equal to the group distance. This flattens the group along the line of sight.',
      group.sloan && 'The galaxy directions use the standard rotation from equatorial coordinates to Galactic longitude and latitude.',
      (group.sloan || group.nest) ? hUnits : 'One megaparsec is 3.261564 million light-years.',
      galacticMath
    ], [source, galactic])
  }

  function render (slot, record) {
    const details = document.createElement('details')
    details.className = 'placement'
    function add (parent, tag, value) {
      const element = document.createElement(tag)
      if (value) element.textContent = value
      parent.append(element)
      return element
    }
    const summary = add(details, 'summary', 'Position & sources')
    add(summary, 'span', record.method)
    const list = add(details, 'dl')
    for (const [key, value] of record.rows) {
      add(list, 'dt', key)
      add(list, 'dd', value)
    }
    for (const text of record.notes) add(details, 'p', text)
    for (const [title, href] of record.sources) {
      const a = add(details, 'a', title + ' ↗')
      a.href = href
      a.target = '_blank'
      a.rel = 'noopener'
    }
    slot.replaceChildren(details)
  }
  return { solar, overview, system, cosmos, render, blackHoleSources }
})()
if (typeof module !== 'undefined') module.exports = Placement
