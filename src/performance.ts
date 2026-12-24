export type Quality = 'auto' | 'economy' | 'high'

// Keep UI text at native resolution. Only the WebGL drawing buffer scales.
export function pixelRatio (width: number, height: number, dpr: number, mode: Quality, level = 0) {
  const pixels = Math.max(1, width * height)
  const budget = mode === 'high' ? 5000000 : mode === 'economy' ? 600000 : 1800000
  const cap = mode === 'high' ? 2 : mode === 'economy' ? 1 : 1.5
  const native = Math.min(dpr, cap, Math.sqrt(budget / pixels))
  return mode === 'auto' ? native * [1, .83, .68, .55][level] : native
}

export class FrameBudget {
  level = 0
  private count = 0
  private elapsed = 0
  private fast = 0
  // Evaluate full windows of active frames. A pause, tab switch, or single
  // shader compilation should not make the resolution oscillate.
  sample (ms: number) {
    if (ms <= 0 || ms > 1000) return false
    this.count++
    this.elapsed += Math.min(ms, 125)
    if (this.count < 12 || this.elapsed < 900) return false
    const average = this.elapsed / this.count
    this.count = this.elapsed = 0
    this.fast = average < 19 ? this.fast + 1 : 0
    if (average > 32 && this.level < 3) this.level++
    else if (this.fast >= 4 && this.level > 0) this.level--
    else return false
    this.fast = 0
    return true
  }
}

// Normalize pixel, line and page deltas. One conventional mouse detent retains
// the old 1.13× zoom. Small trackpad movements keep fractional steps.
export function wheelStep (event: Pick<WheelEvent, 'deltaMode' | 'deltaY'> & { ctrlKey?: boolean }) {
  const unit = event.deltaMode === 1 ? 100 / 3 : event.deltaMode === 2 ? 100 : event.ctrlKey ? 6 : 1
  return Math.max(-1.5, Math.min(1.5, -event.deltaY * unit / 100))
}

export function easeZoom (current: number, goal: number, dt: number) {
  if (Math.abs(Math.log(goal / current)) < .001) return goal
  return current * (goal / current) ** (1 - Math.exp(-Math.min(dt, .12) * 19))
}

// Accumulate optical zoom in log space. A trackpad can emit multiple
// fractional wheel events per paint. Pick at the latest pointer position
// once, and never carry an old frame's gesture through a route change.
type WheelInput = Pick<WheelEvent, 'clientX' | 'clientY' | 'deltaMode' | 'deltaY' | 'ctrlKey'>

export class WheelZoom {
  private route = ''
  private steps = 0
  private clientX = 0
  private clientY = 0

  push (event: WheelInput, route: string) {
    if (route !== this.route) this.clear()
    this.route = route
    this.clientX = event.clientX
    this.clientY = event.clientY
    this.steps += wheelStep(event)
  }

  sample (route: string) {
    const steps = this.steps
    this.clear()
    if (route !== this.route || !steps) return
    return {
      point: { clientX: this.clientX, clientY: this.clientY },
      factor: 1.13 ** Math.min(32, Math.max(-32, steps))
    }
  }

  clear () {
    this.steps = 0
  }
}
