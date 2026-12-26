import type { Specification } from './bodies.ts'

// Compact radii are display units. Equatorial and polar radii are in km.
// Obliquities over 90 degrees account for retrograde spin.
export const planetData: Specification[] = [
  {
    name: 'Mercury',
    displayRadius: 0.46, compactAxis: 5.6,
    equatorial: 2440.5, polar: 2438.3, obliquity: 0.034, spinHours: 1407.6,
    color: 0x8c7853,
    info: {
      diameter: '4,879 km',
      distance: '57.9 million km from Sun',
      day: '58.6 Earth days',
      year: '88 Earth days',
      moons: 0,
      facts: 'Closest planet to the Sun with extreme temperature variations.'
    }
  },
  {
    name: 'Venus',
    displayRadius: 0.68, compactAxis: 8.8,
    equatorial: 6051.8, polar: 6051.8, obliquity: 177.36, spinHours: 5832.6,
    color: 0xffc649,
    info: {
      diameter: '12,104 km',
      distance: '108.2 million km from Sun',
      day: '243 Earth days',
      year: '225 Earth days',
      moons: 0,
      facts: 'Hottest planet in our solar system with a toxic atmosphere.'
    }
  },
  {
    name: 'Earth',
    displayRadius: 0.73, compactAxis: 11.4,
    equatorial: 6378.1, polar: 6356.8, obliquity: 23.44, spinHours: 23.9345,
    color: 0x6b93d6,
    info: {
      diameter: '12,756 km',
      distance: '149.6 million km from Sun',
      day: '24 hours',
      year: '365.25 days',
      moons: 1,
      facts: 'Our home planet, the only known planet with life.'
    }
  },
  {
    name: 'Mars',
    displayRadius: 0.53, compactAxis: 14.9,
    equatorial: 3396.2, polar: 3376.2, obliquity: 25.19, spinHours: 24.6229,
    color: 0xc1440e,
    info: {
      diameter: '6,792 km',
      distance: '227.9 million km from Sun',
      day: '24.6 hours',
      year: '687 Earth days',
      moons: 2,
      facts: 'The Red Planet with the largest volcano in the solar system.'
    }
  },
  {
    name: 'Jupiter',
    displayRadius: 1.65, compactAxis: 19.6,
    equatorial: 71492, polar: 66854, obliquity: 3.13, spinHours: 9.925,
    color: 0xd8ca9d,
    info: {
      diameter: '142,984 km',
      distance: '778.5 million km from Sun',
      day: '9.9 hours',
      year: '11.8 Earth years',
      moons: 115,
      facts: 'Largest planet with a Great Red Spot storm larger than Earth.'
    }
  },
  {
    name: 'Saturn',
    displayRadius: 1.35, compactAxis: 24.2,
    equatorial: 60268, polar: 54364, obliquity: 26.73, spinHours: 10.656,
    color: 0xfad5a5,
    info: {
      diameter: '120,536 km',
      distance: '1.43 billion km from Sun',
      day: '10.7 hours',
      year: '29.4 Earth years',
      moons: 293,
      facts: 'Famous for its spectacular ring system made of ice and rock.'
    }
  },
  {
    name: 'Uranus',
    displayRadius: 1.03, compactAxis: 28.8,
    equatorial: 25559, polar: 24973, obliquity: 97.77, spinHours: 17.24,
    color: 0x4fd0e7,
    info: {
      diameter: '51,118 km',
      distance: '2.87 billion km from Sun',
      day: '17.2 hours',
      year: '84 Earth years',
      moons: 29,
      facts: 'Tilted on its side and rotates like a rolling ball.'
    }
  },
  {
    name: 'Neptune',
    displayRadius: 1, compactAxis: 33,
    equatorial: 24764, polar: 24341, obliquity: 28.32, spinHours: 16.11,
    color: 0x4b70dd,
    info: {
      diameter: '49,528 km',
      distance: '4.5 billion km from Sun',
      day: '16.1 hours',
      year: '164.8 Earth years',
      moons: 16,
      facts: 'Windiest planet with speeds up to 2,100 km/h.'
    }
  }
]
