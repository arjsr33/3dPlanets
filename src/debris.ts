type Belts = Record<'showAsteroidBelt' | 'showKuiperBelt' | 'showTrojans', boolean>
import * as THREE from 'three'

// Representative populations. Each belt is a single GPU draw call.
function createDebris (scene: THREE.Group, pixelRatio: number) {
  let seed = 9876
  function random () {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }

  const days = { value: 0 }
  const compact = { value: true }
  const jupiterAngle = { value: 0 }
  function field (id: keyof Belts, count: number, inner: number, outer: number, color: number, trojans = false) {
    const orbits = []
    const parameters = []
    const tau = 2 * Math.PI
    for (let i = 0; i < count; i++) {
      let a = inner + (outer - inner) * random()
      // Thin the main belt near the 3:1, 5:2 and 2:1 resonances.
      if (inner < 3 && [2.5, 2.82, 3.28].some(gap => Math.abs(a - gap) < 0.03)) continue
      let phase = tau * random()
      if (trojans) {
        a = 5.2 + (random() - 0.5) * 0.4
        phase = (i % 2 ? 1 : -1) * Math.PI / 3 + (random() + random() - 1) * 0.48
      }
      const axis = trojans ? 19.6 + (a - 5.2) * 3
        : inner > 20 ? 33 + (a - 30) * 0.49 : 16 + (a - 2.1) * 2
      orbits.push(a, axis, phase)
      parameters.push(random() ** 2 * 0.23, trojans ? 0 : random() * 0.16, tau * random(), random() ** 3)
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(orbits, 3))
    geometry.setAttribute('properties', new THREE.Float32BufferAttribute(parameters, 4))
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: {
        days, compact, jupiterAngle, trojans: { value: trojans },
        pixelRatio: { value: pixelRatio }, tint: { value: new THREE.Color(color) }
      },
      vertexShader: `
        attribute vec4 properties;
        uniform bool compact, trojans;
        uniform float days, pixelRatio, jupiterAngle;
        varying float opacity;
        void main() {
          float a = position.x;
          float axis = compact ? position.y : a;
          float phase = position.z + (trojans ? jupiterAngle : days * 0.0172021 / (a * sqrt(a)));
          float e = properties.y * (compact ? 0.32 : 1.0);
          float anomaly = phase + e * sin(phase) * (1.0 + e * cos(phase));
          float x = axis * (cos(anomaly) - e);
          float z = axis * sqrt(1.0 - e * e) * sin(anomaly);
          float tilt = properties.x * (compact ? 0.63 : 1.0);
          float node = trojans ? 0.0 : properties.z;
          vec3 p = vec3(x * cos(node) - z * cos(tilt) * sin(node), z * sin(tilt),
                        -x * sin(node) - z * cos(tilt) * cos(node));
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          float size = (0.8 + 1.35 * properties.w) * clamp(52.0 / gl_Position.w, 0.6, 3.5);
          gl_PointSize = pixelRatio * size;
          opacity = (0.25 + 0.59 * properties.w) * (compact || a > 5.0 ? 1.0 : 0.38);
        }
      `,
      fragmentShader: `
        uniform vec3 tint;
        varying float opacity;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          gl_FragColor = vec4(tint, opacity * (1.0 - smoothstep(0.24, 0.5, d)));
        }
      `
    })
    const points = new THREE.Points(geometry, material)
    points.frustumCulled = false
    scene.add(points)
    return { points, id }
  }

  const fields = [
    field('showAsteroidBelt', 5300, 2.1, 3.3, 0xd8b797),
    field('showKuiperBelt', 7400, 30, 50, 0x85b9e5),
    field('showTrojans', 1250, 5, 5.4, 0xffcc7f, true)
  ]
  return {
    resolution (ratio: number) {
      for (const { points } of fields) points.material.uniforms.pixelRatio.value = ratio
    },
    show (visible: boolean, isCompact: boolean, belts: Belts) {
      compact.value = isCompact
      for (const { points, id } of fields) points.visible = visible && belts[id]
    },
    update (time: number, jupiter: THREE.Vector3) {
      days.value = time
      jupiterAngle.value = Math.atan2(-jupiter.z, jupiter.x)
    }
  }
}

// A translucent fan of dust pointing away from the Sun near perihelion.
function createCometTail () {
  const geometry = new THREE.ConeGeometry(0.5, 1, 24, 1, true)
  geometry.translate(0, -0.5, 0)
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `
      varying float fade;
      void main() {
        fade = uv.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      varying float fade;
      void main() {
        gl_FragColor = vec4(0.54, 0.9, 1., 0.36 * fade * fade);
      }
    `
  })
  return new THREE.Mesh(geometry, material)
}

export { createDebris, createCometTail }
