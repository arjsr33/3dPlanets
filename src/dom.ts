// Static controls in the application shell. Dynamically created panels use nullable lookups.
type Controls = {
  button: 'toggleControls' | 'fullscreenBtn' | 'copyLocation' | 'moreStars' | 'exoPause' | 'pauseBtn' | 'resetBtn' | 'nowBtn' | 'routeStatus' | 'solarOut' | 'solarIn' | 'atlasBack' | 'nearby' | 'atlasOut' | 'atlasIn' | 'backToSolar' | 'moonSelection' | 'systemSurface' | 'systemInfo' | 'systemOut' | 'systemIn' | 'titanVisible' | 'titanInfrared' | 'solarFocus' | 'pauseSolar' | 'triggerSolar' | 'playFlare' | 'pauseWeather' | 'stormFocus' | 'backToSystem' | 'planetDetails' | 'spinPlanet' | 'zoomOut' | 'zoomIn' | 'closeDirectory'
  a: 'homeStar' | 'archiveLink'
  input: `speed-${number}` | 'globalSpeed' | 'starSearch' | 'exoRate' | 'moonSpeed' | 'datePicker' | 'searchBodies' | 'showOrbits' | 'showNames' | 'showTrails' | 'showAsteroidBelt' | 'showTrojans' | 'showKuiperBelt' | 'showDwarfs' | 'showMinor' | 'minorLabels' | 'solarSpeed' | 'solarFrame' | 'weatherSpeed' | 'moonSpin'
  output: 'exoSpeed' | 'moonSpeedValue' | 'solarSpeedValue' | 'solarUTC' | 'weatherSpeedValue' | 'moonSpinValue'
  select: 'orbitScale' | 'bodyGroup'
  form: 'dateForm'
  dialog: 'spaceDirectory' | 'planetModal'
}
type Control<Id extends string> = {
  [K in keyof Controls]: Id extends Controls[K] ? HTMLElementTagNameMap[K] : never
}[keyof Controls]
export function byId<Id extends string> (id: Id) {
  const el = document.getElementById(id)
  if (!el) throw new Error('Missing control ' + id)
  return el as [Control<Id>] extends [never] ? HTMLElement : Control<Id>
}
