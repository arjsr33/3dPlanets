import type { Specification } from './bodies.ts'

// Each step is simulated seconds per wall-clock second. Keep the old
// day-per-second playback available, but only by explicit selection.
export const timeRates = [0, 1, 10, 60, 600, 3600, 21600, 28800, 86400, 604800, 2592000, 8640000]
export const secondsPerDay = 86400
export function elapsedDays (seconds: number, speed = 1) {
  return seconds * speed / secondsPerDay
}

export function rateLabel (speed: number) {
  if (speed >= secondsPerDay) return speed / secondsPerDay + ' d/s'
  if (speed >= 3600) return speed / 3600 + ' h/s'
  if (speed >= 60) return speed / 60 + ' min/s'
  return speed + '×'
}

export function timeDescription (speed: number) {
  if (!speed) return 'Stopped'
  if (speed === 1) return 'Real time'
  const [amount, unit] = speed >= secondsPerDay ? [speed / secondsPerDay, 'day'] as const
    : speed >= 3600 ? [speed / 3600, 'hour'] as const
    : speed >= 60 ? [speed / 60, 'minute'] as const : [speed, 'second'] as const
  return amount + ' ' + unit + (amount === 1 ? '' : 's') + ' per second'
}

export function elapsedLabel (days: number) {
  if (days >= 1) return Math.floor(days) + ' d'
  const seconds = Math.floor(days * secondsPerDay)
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(n => String(n).padStart(2, '0')).join(':')
}

// The orbit period is a mean synchronous-spin approximation only for the
// regular moons in the detailed catalogue. Do not assign it to all satellites.
export function spinPeriod (data: Pick<Specification, 'spinHours' | 'parent' | 'name' | 'simplified' | 'elements'>) {
  if (data.spinHours) return data.spinHours / 24
  if (data.parent && !data.simplified && data.name !== 'Hyperion') return data.elements?.period
}

export function spinAngle (days: number, period?: number) {
  return period ? 2 * Math.PI * (days / period % 1) : 0
}
