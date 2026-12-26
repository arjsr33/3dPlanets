import { useSyncExternalStore, type ReactNode } from 'react'

// Each panel observes only its own snapshot. The simulation runs at camera
// cadence, while controls change only on navigation, input or data arrival.
export function model<T extends object> (initial: T) {
  let state = initial
  const listeners = new Set<() => void>()
  const subscribe = (notify: () => void) => {
    listeners.add(notify)
    return () => { listeners.delete(notify) }
  }
  const read = () => state
  return {
    read,
    useKey<K extends keyof T> (key: K) {
      const value = () => state[key]
      return useSyncExternalStore(subscribe, value, value)
    },
    use: () => useSyncExternalStore(subscribe, read, read),
    update (patch: Partial<T>) {
      for (const key in patch) {
        if (Object.is(patch[key], state[key])) continue
        state = { ...state, ...patch }
        for (const notify of listeners) notify()
        return
      }
    }
  }
}

export const belts = model({ showAsteroidBelt: true, showTrojans: true, showKuiperBelt: true })
export const status = model({ fps: 60, date: '', elapsed: '00:00:00' })
export const loading = model({ error: '', fading: false, done: false })
export const toolbar = model({
  paused: false, camera: 'default' as string | null, global: 1, moonSpeed: 1, moonSpin: 1,
  info: 'Select a planet for a close-up, then drag to rotate it.' as ReactNode
})
export const catalog = model({
  hosts: [] as string[], hint: '', count: '' as string, rows: null as ReactNode, empty: false
})
export const system = model({ visible: false, name: '', moons: '', selection: '', dense: false })
export const focus = model({
  name: '', surface: '', moons: '', loading: '', satellite: false, canSpin: true, inSystem: false,
  spinning: false, feature: false, infrared: false
})
export const sunlight = model({
  band: 'activity', motion: true, replay: false, paused: false, rate: 1, frame: 0, max: 0,
  utc: '', play: '▶ Replay'
})
export const weather = model({ paused: false, rate: 1 })
export const navigation = model({
  directory: '', hint: '', notice: '', showPath: false, message: '', retry: null as (() => void) | null
})
export const atlas = model({
  visible: false, deep: false, departing: false, exo: false, showScale: true, back: '', nearby: 'Nearby stars',
  showNearby: true, type: '', name: '', facts: '', home: '', more: false, count: '',
  archive: '', note: '', target: '', playing: true, rate: 1, playback: '', canPlay: true
})
export const tooltip = model({ title: '', text: '' })
export const skyStatus = model({ survey: '', horizon: '', reading: 'Reading sky…' })

type Command = 'pauseBtn' | 'resetBtn' | 'nowBtn' | 'backToSolar' | 'systemSurface' | 'systemInfo'
  | 'systemOut' | 'systemIn' | 'solarOut' | 'solarIn' | 'moonSelection' | 'backToSystem' | 'stormFocus'
  | 'solarFocus' | 'pauseSolar' | 'triggerSolar' | 'playFlare' | 'titanVisible' | 'titanInfrared'
  | 'planetDetails' | 'zoomIn' | 'zoomOut' | 'spinPlanet' | 'pauseWeather' | 'atlasBack'
  | 'atlasOut' | 'atlasIn' | 'nearby' | 'moreStars' | 'exoPause' | 'closeDirectory' | 'copyLocation'
  | 'bodyGroup' | 'searchBodies' | 'datePicker' | 'dateForm' | 'orbitScale' | 'showOrbits'
  | 'showNames' | 'showTrails' | 'layers' | 'solarSpeed' | 'starSearch' | 'exoRate' | 'hideTooltip'

type Bindings = Partial<Record<Command, () => void>> & {
  view?: (name: string) => void
  solar?: (band: string) => void
  moonSpeed?: (value: number) => void
  moonSpin?: (value: number) => void
  globalSpeed?: (value: number) => void
  weatherSpeed?: (value: number) => void
  solarFrame?: (value: number) => void
}

// Lazy-loaded controllers attach their commands once, without mounting
// DOM listeners or retaining nodes from a previous route.
export const actions: Bindings = {}
