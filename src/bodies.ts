import type * as THREE from 'three'
import type { Elements, Orbits } from './orbits.ts'
import type { createCometTail } from './debris.ts'

export interface Specification {
  name: string
  type?: string
  parent?: string
  plane?: string
  simplified?: boolean
  diameter?: number | null
  spinHours?: number | null
  compactAxis?: number
  displayRadius: number
  color?: number
  elements?: Elements
  equatorial: number
  polar: number
  obliquity: number
  depth?: number
  info: {
    facts: string
    diameter: string
    day?: string
    year?: string
    distance?: string
    moons?: number
  }
}

export interface BodyData extends Specification {
  ringSize?: number
  color: number
  model: boolean
  procedural: boolean
  surface: string
  look: {
    seed: number
    ridge: boolean
    unknown: boolean
    levels?: number[]
    dimensions?: string
  }
}

export type Surface = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> & { userData: BodyData }
export type Uniforms = THREE.ShaderMaterial['uniforms']

export interface SolarBody {
  data: BodyData
  mesh: Surface
  orbit: ReturnType<typeof Orbits.fromElements>
  plottedOrbit?: SolarBody['orbit']
  plottedAxis?: number
  path: THREE.LineLoop<THREE.BufferGeometry, THREE.LineBasicMaterial>
  trail: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>
  tail?: ReturnType<typeof createCometTail>
  host?: SolarBody
  moons: SolarBody[]
  featured: SolarBody[]
  dense: boolean
  showAll: boolean
  minor: boolean
  axis: number
  axisRotation: THREE.Quaternion
  days: number
  speedMultiplier: number
  radius: number
  named: boolean
  control?: HTMLElement
  label: HTMLButtonElement
  row?: HTMLElement
}

export interface Inspection {
  planet: SolarBody
  progress: number
  started: number
  orientation: THREE.Quaternion
  zoom: number
  zoomGoal?: number | null
  focused?: boolean
  spin?: boolean
  trackStorm?: boolean
  arrival?: THREE.Quaternion
  trackedZoom?: number
  transition?: {
    start: number
    from: THREE.Quaternion
    target: THREE.Quaternion
    zoom: number
    end: number
  } | null
}
