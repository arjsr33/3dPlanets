// Projected radius in device pixels. Separate promotion and demotion
// thresholds prevent repeated mesh swaps near a boundary.
export function surfaceLevel (radius: number, current: number) {
  if (radius > 300 || (current >= 3 && radius > 240)) return 3
  if (radius > 88 || (current >= 2 && radius > 70)) return 2
  if (radius > 16 || (current >= 1 && radius > 12)) return 1
  return 0
}
