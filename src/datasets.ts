// Rows follow the source archives. Missing measurements are distinct from zero.
type Measurement = number | null
export type PlanetRow = [name: string, period: Measurement, axis: Measurement, e: Measurement, radius: Measurement, flag: string]
export type HostRow = [id: string, l: number, b: number, pc: number, temp: Measurement, mass: Measurement, count: number, planets: PlanetRow[]]
export type SatelliteRow = [name: string, plane: string, epoch: number, a: number, e: number, inclination: number, node: number, argument: number, mean: number, period: number, radius?: number]
export type SurveyStar = [id: string, survey: string, kind: string, ra: number, dec: number, period: Measurement, mag: Measurement, x: number, y: number, u?: number, v?: number, spectral?: string]
export interface HoleRow {
  name: string
  kind: string
  source: string
  mass?: Measurement
  pc?: number
  host?: string
  code?: string
  image?: string
  lb?: [number, number]
  days?: number
  grade?: string
  err?: number
  proxy?: boolean
  sesame?: string
  version?: number
  m1?: Measurement
  m2?: Measurement
  dl?: Measurement
  z?: Measurement
}
type Photo = [source: string, aspect: number, arcmin?: number, id?: string | number, credit?: string]
type Galaxy = [pgc: number, name: string, ra: number, dec: number, l: number, b: number, t: Measurement]
export type VirgoGalaxy = [...Galaxy, distance: Measurement, error: Measurement, mag: Measurement, image?: Photo]
export interface VirgoData {
  groups: [name: string, pgc: number, l: number, b: number, mpc: number, error: number, members: VirgoGalaxy[]][]
  field: [number, number, number][]
}
export interface FlowData {
  nests: [id: number, label: string, l: number, b: number, distance: number, members: [...Galaxy, mag: number, image?: Photo][]][][]
  paths: number[][][]
  field: number[]
}
export type SloanGalaxy = [id: number, ra: number, dec: number, magnitude: number]
export type SloanGroup = [id: number, l: number, b: number, dist: number, galaxies: SloanGalaxy[]]
export interface SloanData {
  clusters: [number, number, number, number, number, number, number, SloanGroup[]][]
  voids: [number, number, number, number, number, number, number][]
  filaments: [number, number, number, number, number, number][]
  previews: number[]
  galaxies: number
}
export interface Catalogues {
  flows: FlowData
  sloan: SloanData
  BlackHoles: HoleRow[]
  Exoplanets: HostRow[]
  VirgoCatalog: VirgoData
  StellarSurveys: Record<string, SurveyStar[]>
}
