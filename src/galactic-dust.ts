// Only the illustrative disk uses pseudo-random positions. Independent
// seeds per particle make successive detail levels exact supersets.
export function dustPositions (width: number, start: number, count: number) {
  const points = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    let seed = Math.imul(start + i + 1, 0x9e3779b1)
    function random () {
      seed ^= seed << 13
      seed ^= seed >>> 17
      seed ^= seed << 5
      return (seed >>> 0) / 4294967296
    }
    const r = Math.sqrt(random())
    const theta = random() * Math.PI * 2
    const thickness = 950 + 5600 * Math.exp(-r * 8)
    points[3 * i] = Math.sin(theta) * r * width / 2
    points[3 * i + 1] = (random() + random() - 1) * thickness
    points[3 * i + 2] = Math.cos(theta) * r * width / 2
  }
  return points
}

export interface DustRequest { width: number, start: number, count: number }
