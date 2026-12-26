import { rateLabel, timeDescription, timeRates } from './playback.ts'
import { ProjectLinks, PageDialog } from './pages.tsx'
import { UniversalSearch, TextCatalogue } from './universal.tsx'
import { motion } from './motion.ts'
import { useEffect, useRef, useState } from 'react'
import { Slot } from './ui.tsx'
import { actions, atlas, belts, catalog, focus, loading, navigation, status, sunlight, system, toolbar, tooltip, weather } from './view.ts'

export function Loading () {
  const state = loading.use()
  return (
    <div id="loadingScreen" role="status" style={{ opacity: state.fading ? 0 : 1, display: state.done ? 'none' : undefined }}>
      <div className="loading-content">
        {state.error || <><div className="solar-loader">
          <div className="sun"></div>
          <div className="planet planet1"></div>
          <div className="planet planet2"></div>
          <div className="planet planet3"></div>
        </div>
        <h2>Loading Space</h2>
        <div className="loading-bar">
          <div className="loading-progress"></div>
        </div></>}
      </div>
    </div>
  )
}

export function DisplayControls () {
  const [hidden, setHidden] = useState(false)
  const [full, setFull] = useState(false)
  const [error, setError] = useState('')
  const label = hidden ? 'Show controls' : 'Hide controls'
  const idle = useRef(0)
  const timer = useRef(0)
  type FullscreenDocument = Document & { webkitExitFullscreen?: () => Promise<void>, webkitFullscreenElement?: Element }
  const active = (doc: FullscreenDocument) => Boolean(doc.fullscreenElement || doc.webkitFullscreenElement)
  useEffect(() => {
    const doc: FullscreenDocument = document
    // A multi-touch gesture can dispatch hundreds of pointer moves. Keep
    // just one idle timer and one style change per period of activity.
    let expires = 0
    const hide = () => {
      const remaining = expires - performance.now()
      if (remaining > 0) idle.current = window.setTimeout(hide, remaining)
      else {
        idle.current = 0
        doc.body.classList.remove('awake')
      }
    }
    const reveal = () => {
      if (!doc.body.classList.contains('controls-hidden')) return
      expires = performance.now() + 2500
      if (idle.current) return
      doc.body.classList.add('awake')
      idle.current = window.setTimeout(hide, 2500)
    }
    const sync = () => { setFull(active(doc)); setError('') }
    sync()
    doc.addEventListener('pointermove', reveal, { passive: true })
    doc.addEventListener('pointerdown', reveal, { passive: true })
    doc.addEventListener('fullscreenchange', sync)
    doc.addEventListener('webkitfullscreenchange', sync)
    return () => {
      doc.removeEventListener('pointermove', reveal)
      doc.removeEventListener('pointerdown', reveal)
      doc.removeEventListener('fullscreenchange', sync)
      doc.removeEventListener('webkitfullscreenchange', sync)
      clearTimeout(idle.current)
      clearTimeout(timer.current)
    }
  }, [])
  function toggle () {
    actions.hideTooltip?.()
    clearTimeout(idle.current)
    idle.current = 0
    document.body.classList.remove('awake')
    const hidden = document.body.classList.toggle('controls-hidden')
    document.getElementById('mainPanel')!.inert = hidden
    setHidden(hidden)
  }
  async function fullscreen () {
    actions.hideTooltip?.()
    const doc: FullscreenDocument = document
    const root = doc.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> }
    const enter = root.requestFullscreen || root.webkitRequestFullscreen
    const exit = doc.exitFullscreen || doc.webkitExitFullscreen
    try {
      if (!enter || !exit) throw Error()
      if (active(doc)) await exit.call(doc)
      else await enter.call(root)
    } catch {
      setError('Fullscreen is unavailable in this browser or window.')
      clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setError(''), 4000)
    }
  }
  return (
    <div id="displayControls" role="group" aria-label="Screen controls">
      <button id="toggleControls" aria-expanded={!hidden} onClick={toggle} aria-controls="mainPanel stats instructions"
        aria-keyshortcuts="H" title={label + ' (H)'}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M9 4v16 M16 9l-3 3 3 3" />
        </svg>
        <span>{label}</span>
      </button>
      <button id="fullscreenBtn" aria-keyshortcuts="F" className={full ? 'active' : ''} onClick={fullscreen}
        title={full ? 'Exit fullscreen (F)' : 'Enter fullscreen (F)'}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path className="expand" d="M9 3H3v6 M15 3h6v6 M3 15v6h6 M21 15v6h-6" />
          <path className="shrink" d="M3 9h6V3 M21 9h-6V3 M9 21v-6H3 M15 21v-6h6" />
        </svg>
        <span>{full ? 'Exit fullscreen' : 'Fullscreen'}</span>
      </button>
      <div id="fullscreenMessage" role="status">{error}</div>
    </div>
  )
}

export function LocationBar () {
  const nav = navigation.use()
  return (
    <div className="location-bar" hidden={!nav.showPath}>
      <nav id="locationPath" className="location-path" aria-label="Current location"><Slot name="locationPath" /></nav>
      <button id="copyLocation" onClick={() => actions.copyLocation?.()} aria-label="Copy link to current location" title="Copy link to current location">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M10 13a5 5 0 0 0 7 .2l3-3a5 5 0 0 0-7-7l-1.6 1.6M14 11a5 5 0 0 0-7-.2l-3 3a5 5 0 0 0 7 7l1.6-1.6" />
        </svg>
      </button>
      <span id="copyStatus" role="status">{nav.notice}</span>
    </div>
  )
}

export function GalaxyPanel () {
  const state = atlas.use()
  return (
    <div id="galaxyPanel" hidden={!state.visible}>
      <header className="atlas-header">
        <div id="atlasType">{state.type}</div>
        <h1 id="atlasName">{state.name}</h1>
        <p id="atlasFacts">{state.facts}</p>
      </header>
      <div id="atlasPlacement"><Slot name="atlasPlacement" /></div>
      <div id="deepPanel" hidden={!state.deep || state.departing}><Slot name="deepPanel" /></div>
      <div id="galaxyList" hidden={state.deep || state.exo}>
        <div className="catalog-links">
          <a href="#/local-group">Local Group ↗</a>
          <a href="#/black-holes">Black holes ↗</a>
        </div>
        <a id="homeStar" href={state.home || undefined} className="atlas-row">
          <span className="star-icon"></span>
          <span><b>Solar System</b><small>Orion Spur · 26,000 ly from center</small></span>
          <span aria-hidden="true">→</span>
        </a>
        <label htmlFor="starSearch">Explore star systems</label>
        <input type="search" placeholder="Find a star or exoplanet" id="starSearch" onInput={() => actions.starSearch?.()} />
        <div id="starCount">{state.count}</div>
        <div id="starResults"><Slot name="starResults" /></div>
        <button id="moreStars" hidden={!state.more} onClick={() => actions.moreStars?.()} type="button">Show more</button>
      </div>
      <div id="exoPanel" hidden={state.deep || !state.exo}>
        <div id="targetFacts">{state.target}</div>
        <div id="exoControls" hidden={!state.canPlay}>
          <button id="exoPause" onClick={() => actions.exoPause?.()}>{state.playing ? 'Pause' : 'Play'}</button>
          <input type="range" id="exoRate" onInput={() => actions.exoRate?.()} defaultValue="1" min="1" max={timeRates.length - 1} step="1" aria-label="Orbit playback speed" aria-valuetext={timeDescription(state.rate)} />
          <output htmlFor="exoRate" id="exoSpeed">{rateLabel(state.rate)}</output>
        </div>
        <div id="playbackRate">{state.playback}</div>
        <div id="exoObjects"><Slot name="exoObjects" /></div>
        <p id="orbitNote">{state.note}</p>
        <a id="archiveLink" href={state.archive || undefined} target="_blank" rel="noopener">View NASA system data ↗</a>
      </div>
      <div className="sources" id="atlasCredits" hidden={state.deep}>
        <a href="https://exoplanetarchive.ipac.caltech.edu/docs/API_PS_columns.html" target="_blank" rel="noopener">NASA Exoplanet Archive</a>
        · December 2026 snapshot of hosts with distance estimates. The mapped systems are a sample of the Milky Way.
        <a href="https://www.jpl.nasa.gov/images/pia10748-our-milky-way-gets-a-makeover-artist-concept/" target="_blank" rel="noopener">Galaxy illustration</a>
        by NASA/JPL-Caltech/R. Hurt (SSC/Caltech). Only catalogued hosts are selectable.
      </div>
    </div>
  )
}

export function ObjectBrowser () {
  const state = catalog.use()
  return (
    <div className="control-section">
      <div className="section-title">Explore <span id="resultCount">{state.count}</span></div>
      <input type="search" id="searchBodies" onInput={() => actions.searchBodies?.()} placeholder="Filter Solar System" aria-label="Filter Solar System objects" />
      <select id="bodyGroup" onChange={() => actions.bodyGroup?.()} aria-label="Browse objects">
        <option value="overview">Sun and planets</option>
        <option value="Planet">Planets</option>
        <option value="Dwarf planet">Dwarf planets</option>
        <option value="Asteroid">Asteroids</option>
        <option value="Comet">Comets</option>
        <option value="Moon">All moons</option>
        <option value="all">All objects</option>
        <optgroup label="Moons by system">
          {state.hosts.map(name => <option key={name} value={name}>{name} moons</option>)}
        </optgroup>
      </select>
      <p className="control-hint">{state.hint}</p>
      <div id="planetControls">{state.rows}</div>
      <p id="emptyResults" hidden={!state.empty}>No matches. Try a different name.</p>
    </div>
  )
}

const beltNames = {
  showAsteroidBelt: 'Asteroid belt',
  showTrojans: 'Trojans',
  showKuiperBelt: 'Kuiper Belt'
}

function BeltControls ({ legend = false }: { legend?: boolean }) {
  const visible = belts.use()
  return <>{(Object.keys(beltNames) as (keyof typeof beltNames)[]).map(id => {
    const name = beltNames[id]
    if (legend) return <button key={id} data-layer={id} aria-pressed={visible[id]} onClick={() => {
      belts.update({ [id]: !visible[id] })
      actions.layers?.()
    }}>{name}</button>
    return <label key={id} className="checkbox-label">
      <input type="checkbox" id={id} checked={visible[id]} onChange={e => belts.update({ [id]: e.currentTarget.checked })} />
      <span className="checkmark" />{id === 'showTrojans' ? 'Jupiter Trojans' : name}
    </label>
  })}</>
}

export function SolarPanel () {
  const state = toolbar.use()
  const map = atlas.use()
  return (
    <div id="solarPanel" hidden={map.visible}>
      <div className="panel-header">
        <h1>Cosmos3D</h1>
        <p className="subtitle">Solar System · 8 planets · 465 moons</p>
      </div>

      <div id="solarPlacement"><Slot name="solarPlacement" /></div>

      <div className="control-section">
        <div className="section-title">System Controls</div>
        <div className="main-controls">
          <button id="pauseBtn" onClick={() => actions.pauseBtn?.()} className={state.paused ? 'control-btn pause' : 'control-btn'}>
            <span className="btn-icon">{state.paused ? '▶️' : '⏸️'}</span>
            <span className="btn-text">{state.paused ? 'Resume' : 'Pause'}</span>
          </button>
          <button id="resetBtn" onClick={() => actions.resetBtn?.()} className="control-btn">
            <span className="btn-icon">🔄</span>
            <span className="btn-text">Reset</span>
          </button>
        </div>

        <div className="global-speed-control">
          <label htmlFor="globalSpeed">Time speed</label>
          <input
            type="range"
            id="globalSpeed" onInput={e => actions.globalSpeed?.(timeRates[e.currentTarget.valueAsNumber])}
            min="0" max={timeRates.length - 1} step="1"
            aria-valuetext={timeDescription(state.global)}
            value={timeRates.indexOf(state.global)}
          />
          <output id="globalSpeedValue" htmlFor="globalSpeed">{rateLabel(state.global)}</output>
        </div>
        <div className="global-speed-control">
          <label htmlFor="moonSpeed">Moon orbits</label>
          <input type="range" id="moonSpeed" onInput={e => actions.moonSpeed?.(e.currentTarget.valueAsNumber)} min="0" max="5" step="0.05" value={state.moonSpeed} />
          <output id="moonSpeedValue" htmlFor="moonSpeed">{state.moonSpeed + '×'}</output>
        </div>
        <div className="scale-control">
          <label htmlFor="orbitScale">Orbit spacing</label>
          <select id="orbitScale" onChange={() => actions.orbitScale?.()}>
            <option value="compact">Compact</option>
            <option value="au">True distances</option>
          </select>
        </div>
        <div id="qualityPicker"><Slot name="qualityPicker" /></div>
        <form id="dateForm" onSubmit={e => { e.preventDefault(); actions.dateForm?.() }} className="scale-control">
          <label htmlFor="datePicker">UTC</label>
          <input id="datePicker" onInput={() => actions.datePicker?.()} type="date" min="1800-01-01" max="2050-12-31" required />
          <button type="submit">Go</button>
          <button id="nowBtn" onClick={() => actions.nowBtn?.()} type="button">Now</button>
        </form>
        <p className="scale-note">1× is real time. Move the time slider to speed up orbits and rotation. Bodies are enlarged. Choose a date and press Go to pause there.</p>
      </div>

      <ObjectBrowser />
    <div className="control-section">
        <div className="section-title">Camera Views</div>
        <div className="view-controls">
          <button className={state.camera === 'default' ? 'view-btn active' : 'view-btn'} data-view="default" onClick={() => actions.view?.('default')}>Default</button>
          <button className={state.camera === 'top' ? 'view-btn active' : 'view-btn'} data-view="top" onClick={() => actions.view?.('top')}>Top View</button>
          <button className={state.camera === 'side' ? 'view-btn active' : 'view-btn'} data-view="side" onClick={() => actions.view?.('side')}>Side View</button>
          <button className={state.camera === 'fit' ? 'view-btn active' : 'view-btn'} data-view="fit" onClick={() => actions.view?.('fit')}>Fit all</button>
        </div>
      </div>

      <div className="control-section">
        <div className="section-title">Display Options</div>
        <div className="checkbox-group">
          <label className="checkbox-label">
            <input type="checkbox" id="showOrbits" onChange={() => actions.showOrbits?.()} defaultChecked />
            <span className="checkmark"></span>
            Show Orbit Lines
          </label>
          <label className="checkbox-label">
            <input type="checkbox" id="showNames" onChange={() => actions.showNames?.()} defaultChecked />
            <span className="checkmark"></span>
            Show Names
          </label>
          <label className="checkbox-label">
            <input type="checkbox" id="showTrails" onChange={() => actions.showTrails?.()} />
            <span className="checkmark"></span>
            Show Orbit Trails
          </label>
        </div>
      </div>

      <div className="control-section" id="layers" onChange={() => actions.layers?.()}>
        <div className="section-title">Solar system layers</div>
        <div className="checkbox-group">
          <BeltControls />
          <label className="checkbox-label"><input type="checkbox" id="showDwarfs" defaultChecked /><span className="checkmark"></span>Dwarf planets</label>
          <label className="checkbox-label"><input type="checkbox" id="showMinor" defaultChecked /><span className="checkmark"></span>Asteroids &amp; comets</label>
          <label className="checkbox-label"><input type="checkbox" id="minorLabels" /><span className="checkmark"></span>Small object names &amp; paths</label>
        </div>
        <p className="scale-note">The belts and Trojan swarms show representative particles. Named objects have individual orbits.</p>
      </div>

      <div className="control-section">
        <div className="section-title">Information</div>
        <div id="infoPanel" className="info-content">{state.info}</div>
      </div>
      <div className="sources">
        Planet, Pluto and lunar markers use
        <a href="https://ssd.jpl.nasa.gov/doc/de440_de441.html" target="_blank" rel="noopener">JPL DE440</a>
        when available. Approximate paths use JPL’s
        <a href="https://ssd.jpl.nasa.gov/planets/approx_pos.html" target="_blank" rel="noopener">planet tables</a>,
        <a href="https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html" target="_blank" rel="noopener">Small-Body Database</a>
        and <a href="https://ssd.jpl.nasa.gov/sats/elem/" target="_blank" rel="noopener">satellite elements</a>.
        Moon counts follow the <a href="https://ssd.jpl.nasa.gov/sats/discovery.html" target="_blank" rel="noopener">JPL discovery list</a> (December 2026).
        Moon views align the local reference planes for comparison. Positions drift over time.
        Colors and brightness are approximations. See Info for each object's imagery or shape data.
        Maps and shapes adapted from <a href="https://science.nasa.gov/resource/pluto-3d-model/" target="_blank" rel="noopener">NASA VTAD</a>,
        <a href="https://naif.jpl.nasa.gov/pub/naif/ROSETTA/kernels/dsk/" target="_blank" rel="noopener">ESA Rosetta / NASA NAIF</a> and
        <a href="https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/pck00011.tpc" target="_blank" rel="noopener">JPL radii</a>.
        <a href="https://astro.troja.mff.cuni.cz/projects/damit/asteroids/browse" target="_blank" rel="noopener">DAMIT</a> shapes
        (Astronomical Institute of Charles University, J. Ďurech and V. Sidorin) normalized for display.
        <a href="https://www.solarsystemscope.com/textures/" target="_blank" rel="noopener">Solar System Scope</a> maps resized, compressed and color adjusted.
        DAMIT and Solar System Scope assets use
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>.
      </div>
      </div>
  )
}

export function SystemTools () {
  const state = system.use()
  return (
    <div id="systemView" hidden={!state.visible}>
      <div className="planet-caption">
        <strong id="systemTitle">{state.name}</strong>
        <span id="moonSummary" aria-live="polite">{state.moons}</span>
      </div>
      <div className="planet-tools" role="group" aria-label="Moon system">
        <button id="backToSolar" onClick={() => actions.backToSolar?.()} title="Return to the Solar System (Esc)">← Solar system</button>
        <button id="moonSelection" onClick={() => actions.moonSelection?.()} hidden={!state.dense}>{state.selection}</button>
        <button id="systemSurface" onClick={() => actions.systemSurface?.()}>Surface</button>
        <button id="systemInfo" onClick={() => actions.systemInfo?.()}>Info</button>
        <button id="systemOut" onClick={() => actions.systemOut?.()} aria-label="Zoom out">−</button>
        <button id="systemIn" onClick={() => actions.systemIn?.()} aria-label="Zoom in">+</button>
      </div>
    </div>
  )
}

export function InspectionTools () {
  const state = focus.use()
  const host = system.use()
  const sun = sunlight.use()
  const clouds = weather.use()
  const speed = toolbar.use()
  return (
    <div id="planetView" hidden={!state.name}>
        <div className="planet-caption">
          <strong id="focusName" aria-live="polite">{state.name}</strong>
          <span id="surfaceType">{state.surface}</span>
          <span id="focusMoons">{state.moons}</span>
          <span id="textureStatus" role="status">{state.loading}</span>
          <span>Drag to rotate · Scroll or pinch to zoom</span>
        </div>
        <div className="planet-tools" id="titanSpectrum" role="group" aria-label="Titan observation wavelength" hidden={state.name !== 'Titan'}>
          <button id="titanVisible" onClick={() => actions.titanVisible?.()} aria-pressed={!state.infrared}>Visible light</button>
          <button id="titanInfrared" onClick={() => actions.titanInfrared?.()} aria-pressed={state.infrared}>Near-infrared</button>
        </div>
        <div id="solarTools" hidden={state.name !== 'Sun'}>
          <div id="solarSpectrum" className="planet-tools" role="group" aria-label="Solar observation">
            <button data-solar="activity" onClick={() => actions.solar?.('activity')} aria-pressed={sun.band === 'activity'}>Activity</button>
            <button data-solar="spots" onClick={() => actions.solar?.('spots')} aria-pressed={sun.band === 'spots'}>Sunspots</button>
            <button data-solar="corona" onClick={() => actions.solar?.('corona')} aria-pressed={sun.band === 'corona'}>Corona</button>
            <button data-solar="flare" onClick={() => actions.solar?.('flare')} aria-pressed={sun.band === 'flare'}>X9.0 flare</button>
            <button id="solarFocus" onClick={() => actions.solarFocus?.()} title={state.feature ? 'Restore the full disk' : 'Center active region 3842'}>{state.feature ? 'Full Sun' : 'Find spot'}</button>
          </div>
          <div id="solarMotion" className="planet-tools" role="group" aria-label="Simulated solar activity" hidden={!sun.motion}>
            <button id="pauseSolar" aria-label={sun.paused ? 'Play solar activity' : 'Pause solar activity'} onClick={() => actions.pauseSolar?.()}>{sun.paused ? '▶ Play' : 'Ⅱ Pause'}</button>
            <input id="solarSpeed" aria-valuetext={sun.rate + '×'} onInput={() => actions.solarSpeed?.()} type="range" min="0" max="4" step="1" defaultValue="2" aria-label="Solar motion speed"/>
            <output htmlFor="solarSpeed" id="solarSpeedValue">{sun.rate + '×'}</output>
            <button id="triggerSolar" onClick={() => actions.triggerSolar?.()}>Trigger flare</button>
          </div>
          <div id="solarReplay" className="planet-tools" hidden={!sun.replay}>
            <button id="playFlare" onClick={() => actions.playFlare?.()}>{sun.play}</button>
            <input id="solarFrame" max={sun.max} aria-valuetext={sun.utc} value={sun.frame}
              onInput={e => {
                const frame = e.currentTarget.valueAsNumber
                sunlight.update({ frame })
                actions.solarFrame?.(frame)
              }} type="range" min="0" step="1" aria-label="SDO flare observation time"/>
            <output htmlFor="solarFrame" id="solarUTC">{sun.utc}</output>
          </div>
        </div>
        <div id="jupiterTools" hidden={state.name !== 'Jupiter'}>
          <div className="planet-tools" role="group" aria-label="Simulated Jupiter weather">
            <button id="pauseWeather" aria-label={clouds.paused ? 'Play Jupiter weather' : 'Pause Jupiter weather'} onClick={() => actions.pauseWeather?.()}>{clouds.paused ? '▶ Play' : 'Ⅱ Pause'}</button>
            <label htmlFor="weatherSpeed">Clouds</label>
            <input id="weatherSpeed" aria-valuetext={timeDescription(clouds.rate)} aria-label="Jupiter weather speed"
              onInput={e => actions.weatherSpeed?.(timeRates[e.currentTarget.valueAsNumber])} type="range"
              min="1" max={timeRates.indexOf(86400)} step="1" value={timeRates.indexOf(clouds.rate)} />
            <output htmlFor="weatherSpeed" id="weatherSpeedValue">{rateLabel(clouds.rate)}</output>
            <button id="stormFocus" onClick={() => actions.stormFocus?.()} title={state.feature ? 'Restore the full disk' : 'Zoom to the Great Red Spot'}>{state.feature ? 'Full Jupiter' : 'Great Red Spot'}</button>
          </div>
        </div>
        <div id="moonSpinControl" hidden={!state.satellite || !state.canSpin}>
          <label htmlFor="moonSpin">Moon spin</label>
          <input id="moonSpin" onInput={e => actions.moonSpin?.(e.currentTarget.valueAsNumber)} type="range" min="0" max="5" step="0.1" value={speed.moonSpin} />
          <output htmlFor="moonSpin" id="moonSpinValue">{speed.moonSpin + '×'}</output>
        </div>
        <div className="planet-tools" role="group" aria-label="Close-up controls">
          <button id="backToSystem" onClick={() => actions.backToSystem?.()} title={'Back to ' + (state.inSystem ? host.name : 'solar system') + ' (Esc)'}>{state.inSystem ? '← Moons' : '← System'}</button>
          <button id="planetDetails" onClick={() => actions.planetDetails?.()}>Info</button>
          <button id="spinPlanet" hidden={!state.canSpin} onClick={() => actions.spinPlanet?.()} aria-pressed={state.spinning}>Auto spin</button>
          <button id="zoomOut" onClick={() => actions.zoomOut?.()} aria-label="Zoom out">−</button>
          <button id="zoomIn" onClick={() => actions.zoomIn?.()} aria-label="Zoom in">+</button>
        </div>
      </div>
  )
}

export function AtlasTools () {
  const state = atlas.use()
  return (
    <div id="atlasHUD" hidden={!state.visible}>
      <div id="mapScale" hidden={!state.showScale}><span></span><i></i></div>
      <div className="atlas-tools" role="group" aria-label="Space navigation">
        <button id="atlasBack" onClick={() => actions.atlasBack?.()}>{state.back}</button>
        <button id="nearby" hidden={!state.showNearby} onClick={() => actions.nearby?.()}>{state.nearby}</button>
        <button id="atlasOut" onClick={() => actions.atlasOut?.()} aria-label="Zoom out">−</button>
        <button id="atlasIn" onClick={() => actions.atlasIn?.()} aria-label="Zoom in">+</button>
      </div>
    </div>
  )
}

export function Viewport () {
  const map = atlas.use()
  return (
    <div id="viewport">
      <div className="atlas-tools" id="solarZoom" role="group" aria-label="Zoom through space">
        <button id="solarOut" onClick={() => actions.solarOut?.()} aria-label="Zoom out toward the Milky Way" title="Zoom out toward the Milky Way">−</button>
        <button id="solarIn" onClick={() => actions.solarIn?.()} aria-label="Zoom in" title="Zoom in">+</button>
      </div>
      <div id="deepSky" hidden={!map.deep && !map.departing}></div>
      <div id="stellarLabels" hidden={!map.visible}><Slot name="stellarLabels" /></div>
      <AtlasTools />
      <div id="planetLabels"><Slot name="planetLabels" /></div>
      <div id="beltLegend" role="group" aria-label="Belt visibility">
        <BeltControls legend />
      </div>
      <SystemTools />
      <InspectionTools />
      <canvas id="spaceCanvas" role="img" aria-label="Three-dimensional sky. Use Search the universe to browse destinations by name or type." />
    </div>
  )
}

export function Directory () {
  const nav = navigation.use()
  return (
    <>
      <button id="routeStatus" role="status" hidden={!nav.message} onClick={() => nav.retry?.()}>{nav.message}</button>
      <dialog id="spaceDirectory" onCancel={e => { e.preventDefault(); actions.closeDirectory?.() }} aria-labelledby="directoryTitle">
        <div className="location-bar">
          <nav id="directoryPath" className="location-path" aria-label="Browse space"><Slot name="directoryPath" /></nav>
          <button id="closeDirectory" onClick={() => actions.closeDirectory?.()} aria-label="Return to explorer" title="Return to explorer">×</button>
        </div>
        <h2 id="directoryTitle" tabIndex={-1}>{nav.directory}</h2>
        <p id="directoryHint">{nav.hint}</p>
        <div id="spaceDestinations"><Slot name="spaceDestinations" /></div>
      </dialog>
    </>
  )
}

export function InfoDialog () {
  return (
    <dialog onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close() }} id="planetModal" className="modal" aria-labelledby="modalTitle">
      <div className="modal-content">
        <button className="close" onClick={e => e.currentTarget.closest('dialog')?.close()} aria-label="Close">&times;</button>
        <h2 id="modalTitle"><Slot name="modalTitle" /></h2>
        <div id="modalBody"><Slot name="modalBody" /></div>
      </div>
    </dialog>
  )
}

export function Tooltip () {
  const tip = tooltip.use()
  return (
    <div id="tooltip">
      <div className="tooltip-content">
        <div className="tooltip-title">{tip.title}</div>
        <div className="tooltip-details">{tip.text}</div>
      </div>
    </div>
  )
}

export function Stats () {
  const stats = status.use()
  return (
    <div id="stats">
      <div className="stat-item">
        <span className="stat-label">FPS:</span>
        <span id="fpsCounter">{stats.fps}</span>
      </div>
      <div className="stat-item">
        <span className="stat-label">UTC</span>
        <span id="currentDate">{stats.date}</span>
      </div>
      <div className="stat-item">
        <span className="stat-label">Elapsed:</span>
        <span id="timeCounter">{stats.elapsed}</span>
      </div>
    </div>
  )
}

export function Instructions () {
  return (
    <div id="instructions">
      <div className="instruction-item">🖱️ Drag to rotate camera</div>
      <div className="instruction-item">🎯 Select a name to zoom in</div>
      <div className="instruction-item">Scroll out to the Milky Way</div>
      <div className="instruction-item">⌨️ Press SPACE to pause</div>
    </div>
  )
}

function MotionControls () {
  const options = motion.use()
  useEffect(() => {
    document.body.classList.toggle('low-motion', options.reduced || options.frozen)
  }, [options])
  return <div className="motion-options" role="group" aria-label="Animation preferences">
    <button aria-pressed={options.reduced} onClick={() => motion.update({ reduced: !options.reduced })}>Reduce motion</button>
    <button aria-pressed={options.frozen} onClick={() => motion.update({ frozen: !options.frozen })}>{options.frozen ? 'Resume motion' : 'Pause motion'}</button>
  </div>
}

export function Explorer () {
  if (loading.use().error) return <TextCatalogue />
  return <>
    <Loading />
    <DisplayControls />
    <main id="mainPanel" aria-label="Space explorer">
      <LocationBar />
      <UniversalSearch />
      <MotionControls />
      <GalaxyPanel />
      <SolarPanel />
      <ProjectLinks />
    </main>
    <PageDialog />
    <Viewport />
    <Directory />
    <InfoDialog />
    <Tooltip />
    <Stats />
    <Instructions />
  </>
}
