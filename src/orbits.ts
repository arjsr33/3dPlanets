export type Vector3 = [number, number, number]
export interface Elements {
  a: number
  e: number
  tilt: number
  node: number
  argument: number
  mean: number
  period: number
  epochJD?: number
}

// JPL, Approximate Positions of the Planets, Table 1 (1800–2050).
// https://ssd.jpl.nasa.gov/planets/approx_pos.html
// Each pair gives a (AU), e, i, L, longitude of perihelion and node (degrees)
// at J2000, then their rates per Julian century. Earth is the Earth–Moon barycenter.
const Orbits = (() => {
  const elements = {
    Mercury: [
      [0.38709927, 0.20563593, 7.00497902, 252.25032350, 77.45779628, 48.33076593],
      [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081]
    ],
    Venus: [
      [0.72333566, 0.00677672, 3.39467605, 181.97909950, 131.60246718, 76.67984255],
      [0.00000390, -0.00004107, -0.00078890, 58517.81538729, 0.00268329, -0.27769418]
    ],
    Earth: [
      [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0],
      [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0]
    ],
    Mars: [
      [1.52371034, 0.09339410, 1.84969142, -4.55343205, -23.94362959, 49.55953891],
      [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343]
    ],
    Jupiter: [
      [5.20288700, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909],
      [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106]
    ],
    Saturn: [
      [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448],
      [-0.00125060, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794]
    ],
    Uranus: [
      [19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.95427630, 74.01692503],
      [-0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589]
    ],
    Neptune: [
      [30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574],
      [0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.00508664]
    ]
  }
  const radians = Math.PI / 180
  const tau = 2 * Math.PI

  function atDate (name: keyof typeof elements, timestamp: number) {
    const centuries = (timestamp - Date.UTC(2000, 0, 1, 12)) / (36525 * 86400000)
    const [base, rates] = elements[name]
    const [a, e, tilt, longitude, perihelion, node] =
      base.map((value, i) => value + centuries * rates[i])
    return fromElements({
      a, e, tilt, node, argument: perihelion - node, mean: longitude - perihelion,
      period: 360 * 36525 / (rates[3] - rates[4])
    })
  }

  function fromElements ({ a, e, tilt, node, argument, mean, period, epochJD }: Elements, timestamp = 0) {
    const elapsed = epochJD ? timestamp / 86400000 + 2440587.5 - epochJD : 0
    const i = tilt * radians
    const w = argument * radians
    const n = node * radians
    const { sin, cos } = Math

    // Rotate orbital coordinates into J2000 ecliptic coordinates and then
    // map (X, Y, Z) to Three.js (X, Z, -Y), retaining right-handed motion.
    function point (eccentricAnomaly: number, axis = a): Vector3 {
      const x = axis * (cos(eccentricAnomaly) - e)
      const y = axis * Math.sqrt(1 - e * e) * sin(eccentricAnomaly)
      const u = x * cos(w) - y * sin(w)
      const v = x * sin(w) + y * cos(w)
      return [
        u * cos(n) - v * sin(n) * cos(i),
        v * sin(i),
        -u * sin(n) - v * cos(n) * cos(i)
      ]
    }

    // Advance the mean anomaly uniformly. Kepler's equation supplies the
    // faster motion at perihelion and slower motion at aphelion.
    const motion = tau / period
    const initial = (mean * radians + elapsed * motion) % tau
    function position (days: number, axis = a) {
      const phase = (initial + days * motion) % tau
      // Start high-eccentricity solves at the far end of the ellipse.
      const target = Math.atan2(sin(phase), cos(phase))
      let anomaly = e < 0.8 ? target : Math.sign(target) * Math.PI
      for (let step = 0; step < 16; step++) {
        const change = (anomaly - e * sin(anomaly) - target) / (1 - e * cos(anomaly))
        anomaly -= change
        if (Math.abs(change) < 1e-12) break
      }
      return point(anomaly, axis)
    }

    return { a, e, tilt, node, argument, mean, epochJD, period: tau / motion, point, position }
  }

  return { atDate, fromElements }
})()

export { Orbits }
