import type * as THREE from 'three'
import type { Route } from './routes.ts'
import type { SloanGroup } from './datasets.ts'

export type Sky = THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>
export type Pointer = Pick<MouseEvent, 'clientX' | 'clientY'>
export type Open = NonNullable<Route['open']>
export interface View {
  center: THREE.Vector3
  span: number
  tilt: number
  yaw: number
  fade: number
  outer?: number
  horizon?: number
  web?: number
  survey?: number
  skyMap?: number
  skyZoom?: number
  basin?: number
  emphasis?: number
}
export interface XY { x: number, y: number }
export type Project = (item: { point: THREE.Vector3 }) => XY | undefined
export interface Label extends XY {
  star: AtlasNode
  radius?: number
  left?: number
  top?: number
}
export interface PlacedLabel extends Label { top: number, left: number, right: number }
export type Mark = (star: AtlasNode, at: XY | undefined, radius: number, pad: number) => void
export type Pin = (star: AtlasNode, at: XY, radius: number) => void
export type Photo = [string, string, number, number, string, string, string, [string, number, number, number][]?]

// Renderer nodes are assembled in phases. Registration supplies routes, then
// map preparation supplies projection coordinates and lazy child collections.
interface Location extends XY {
  name: string
  short: string
  label: string
  alias: string
  type: string
  id: string
  search: string
  searchState?: { text: string, kind: string }
  members: import('./datasets.ts').FlowData['nests'][number][number][5]
  route: Route
  view: View
  point: THREE.Vector3
  position: number[]
  distance: number
  ra: number
  dec: number
  l: number
  b: number
  color: string
  kind: string
  count: number
  index: number
  number: number
  size: number
  core?: boolean
  favorite?: boolean
  collection?: boolean
  member?: boolean
  web?: boolean
  sloan?: boolean
  horizon?: boolean
  stellar?: boolean
  blackHole?: boolean
}

interface SurveyFeature {
  survey: string | boolean
  basins: AtlasNode[]
  home: AtlasNode
  groups: AtlasNode[]
  galaxies: AtlasNode[]
  region: AtlasNode
  basin: AtlasNode
  cover: AtlasNode
  nearbyClusters: AtlasNode[]
  last: AtlasNode
  framing: [number[], number, number, number]
  anchor: number[]
  rows: SloanGroup[]
  clusters: AtlasNode[]
  voids: AtlasNode[]
  filaments: AtlasNode[]
  byLength: AtlasNode[]
  byRadius: AtlasNode[]
  pointCount: number
  galaxyCount: number
  xyz: number[]
  offset: number
  points: number
  radius: number
  diameter: number
  length: number
  edge: number
  effective: number
  nest: number
}
interface Galaxy {
  raw: string
  pgc: number
  arcmin: number
  photos: Photo[]
  stars: AtlasNode[]
  galaxy: AtlasNode
  pos: number[][]
  mag: number
  spectral: string
  error: number
}
interface System {
  worlds: AtlasNode[]
  star: Route
  pc: number
  temp: number
  mass: number
  axis: number
  period: number
  flag: string
  estimated: string | null
  e: number | null
}
interface BlackHole {
  source: string
  grade: string
  image: string
  host: string
  days: number
  err: number
  proxy: boolean
  code: string
  lb: [number, number]
  sesame: string
  contributors: { name: string, pc: number, angle: number, fraction: number }[]
  spread: number[]
  version: number
  m1: number
  m2: number
  dl: number
  z: number
}
export interface AtlasNode extends Location, SurveyFeature, Galaxy, System, BlackHole {
  nucleus: AtlasNode
  neighbors?: string[]
  featured: AtlasNode[]
  component?: number
  centerSky?: () => void
}
export type Atlas = { route: Route, groups: AtlasNode[], galaxies: AtlasNode[] }
export type SkyModel = typeof import('./stellar.ts').Stellar
export type MapView = ReturnType<typeof import('./galaxy.ts').createGalacticMap>
