import * as THREE from 'three'

// Schwarzschild null geodesics in units G = c = M = 1. Each image pixel
// defines a plane through the observer and the origin. Integrate u = 1 / r
// from infinity along rays of impact parameter b, then sample the solution
// where that plane intersects the disk. Extra samples resolve the photon ring.
function photonTable (width = 2048, steps = 256) {
  const height = steps * 3 + 1
  const critical = Math.sqrt(27)
  const h = Math.PI / steps
  const bytes = new Uint8Array(width * height * 4)
  const acceleration = (u: number) => u * (3 * u - 1)
  for (let i = 0; i < width; i++) {
    const t = 2 * i / (width - 1) - 1
    const b = critical + t * t * (t < 0 ? -critical : 90)
    let u = 0
    let v = 1 / Math.max(.001, b)
    let exit = 0
    for (let j = 0; j < height; j++) {
      const offset = 4 * (width * j + i)
      const value = Math.round(u * 131070)
      bytes[offset] = value >> 8
      bytes[offset + 1] = value & 255
      if (u >= .5 || exit) continue
      // Classical RK4 on u' = v, v' = 3u² - u.
      const a = acceleration(u)
      const k2 = v + h * a / 2
      const a2 = acceleration(u + h * v / 2)
      const k3 = v + h * a2 / 2
      const a3 = acceleration(u + h * k2 / 2)
      const k4 = v + h * a3
      const a4 = acceleration(u + h * k3)
      const du = h * (v + 2 * k2 + 2 * k3 + k4) / 6
      v += h * (a + 2 * a2 + 2 * a3 + a4) / 6
      if (u + du <= 0) exit = h * (j - u / du)
      u = Math.max(0, Math.min(.5, u + du))
    }
    bytes[4 * i + 2] = Math.round(127.5 * (1 + Math.cos(exit)))
    bytes[4 * i + 3] = Math.round(127.5 * (1 + Math.sin(exit)))
  }
  return { bytes, width, height }
}


function createBlackHoleView () {
  const { bytes, width, height } = photonTable()
  const rays = new THREE.DataTexture(bytes, width, height, THREE.RGBAFormat)
  const noise = new THREE.DataTexture(new Uint8Array(256 * 256 * 4), 256, 256, THREE.RGBAFormat)
  let seed = 78916
  for (let i = 0; i < noise.image.data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    noise.image.data[i] = seed >>> 24
  }
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping
  for (const texture of [rays, noise]) {
    texture.minFilter = texture.magFilter = THREE.LinearFilter
    texture.needsUpdate = true
  }
  noise.generateMipmaps = true
  noise.minFilter = THREE.LinearMipmapLinearFilter
  const scene = new THREE.Scene()
  const camera = new THREE.Camera()
  const uniforms = {
    rays: { value: rays }, noiseMap: { value: noise },
    dimensions: { value: new THREE.Vector2(width, height) },
    offset: { value: new THREE.Vector2() },
    aspect: { value: new THREE.Vector2() }, elevation: { value: .22 },
    roll: { value: 0 }, time: { value: 0 }, zoom: { value: 1 }, alpha: { value: 1 }
  }
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, depthTest: false,
    vertexShader: `
      varying vec2 screen;
      void main() {
        screen = position.xy;
        gl_Position = vec4(screen, 0., 1.);
      }`,
    fragmentShader: `
      varying vec2 screen;
      uniform vec2 dimensions, aspect, offset;
      uniform sampler2D rays, noiseMap;
      uniform float zoom, time, elevation, roll, alpha;
      const float PI = 3.14159265;
      const float critical = 5.196152423;
      float inverseRadius(float x, float angle) {
        vec2 coord = vec2(x, (.5 + (dimensions.y - 1.) * angle / (3.*PI)) / dimensions.y);
        return dot(texture2D(rays,coord).rg,vec2(256.,1.)) / 514.;
      }
      // Periodic angular texture coordinates avoid a seam at the azimuth wrap.
      float noiseAt(vec2 v) { return texture2D(noiseMap,v).x; }
      float filaments(float r, float phi) {
        float invPeriod = pow(6./r,1.5);
        float lr = log(r);
        float a = (phi + 1.6*lr) / (2.*PI);
        float motion = time*.085 * invPeriod;
        // Two shearing patterns cross-fade before excessive winding.
        float cycle = time/26.;
        float t0 = fract(cycle)-.5, t1 = fract(cycle+.5)-.5;
        vec2 uv = vec2(a,lr*.85);
        float warp = noiseAt(vec2(a-motion,lr*.065))-.5;
        uv.y += warp*.055;
        float cloud = mix(noiseAt(uv+vec2(-t1*2.21*invPeriod,.5)),
                          noiseAt(uv-vec2(t0*2.21*invPeriod,0.)), .5+.5*cos(t0*2.*PI));
        vec2 p = vec2(cos(phi-motion*6.),sin(phi-motion*6.));
        float streaks = noiseAt(vec2(lr*1.37 + .034*warp, .046*p.y+.03*p.x));
        float grain = noiseAt(vec2(lr*3.25+.005*warp, .12*p.x+.06*p.y));
        float broad = noiseAt(vec2(lr*.36,.012*p.x+.018*p.y));
        float f = .24*cloud+.26*streaks+.16*grain+.34*broad;
        return .22 + pow(f,3.5)*7.1;
      }
      vec4 disk(float u, vec2 dir, float angle, float b, float s, float c) {
        if (u < .018 || u > .166667) return vec4(0.);
        float r = 1./u;
        vec2 hit = vec2(dir.x*sin(angle),c*cos(angle)-s*dir.y*sin(angle));
        float phi = atan(hit.y,hit.x);
        float gas = filaments(r,phi);
        // Circular orbits, gravitational redshift and line-of-sight Doppler shift.
        float shift = sqrt(1.-3.*u)/(1.+b*dir.x*c*u*sqrt(u));
        float flux = max(0.,(1.-sqrt(6.*u))*pow(6.*u,3.));
        float energy = pow(flux*18.,1.1) * gas * pow(shift,1.98);
        float coverage = smoothstep(6.,6.55,r)*(1.-smoothstep(23.,54.,r));
        vec3 color = mix(vec3(1.,.09,.018),vec3(1.,.57,.24),clamp(shift*.86- .24,0.,1.));
        color += vec3(.16,.41,.65)*smoothstep(.35,1.55,energy);
        return vec4(color*energy*coverage,coverage);
      }
      float stars(vec2 p) {
        vec2 cell = floor(p);
        vec4 n = texture2D(noiseMap,(cell+.5)/256.);
        vec2 d = fract(p)-.12-.76*n.xy;
        return smoothstep(.96,1.,n.z)*exp(-dot(d,d)*170.)*(.07+.6*n.w);
      }
      void main() {
        float cr = cos(roll), sr = sin(roll);
        vec2 pos = mat2(cr,-sr,sr,cr)*((screen-offset)*aspect)*16.7/zoom;
        float b = max(.001,length(pos));
        vec2 dir = pos/b;
        float q = sign(b-critical)*sqrt(abs(b-critical)/(b<critical?critical:90.));
        float x = (.5+(dimensions.x-1.)*clamp(.5+.5*q,0.,1.))/dimensions.x;
        float s = sin(elevation), c = cos(elevation);
        float angle = atan(s,-dir.y*c);
        vec4 primary = disk(inverseRadius(x,angle),dir,angle,b,s,c);
        vec4 secondary = disk(inverseRadius(x,angle+PI),dir,angle+PI,b,s,c);
        vec4 third = disk(inverseRadius(x,angle+2.*PI),dir,angle+2.*PI,b,s,c);
        float delta = abs(b-critical);
        float escape = smoothstep(critical-.007,critical+.007,b);
        vec2 ray = texture2D(rays,vec2(x,.5/dimensions.y)).ba*2.-1.;
        vec2 sky = dir*ray.y + ray.x*vec2(.5,.35);
        vec3 space = vec3(.002,.003,.009) + vec3(.008,.006,.014)*noiseAt(sky*.16);
        space += vec3(.78,.85,1.)*(stars(sky*100.)+stars(sky*161.)*.44);
        vec3 light = mix(space*escape,vec3(0.),third.a) + third.rgb;
        light = light*(1.-secondary.a)+secondary.rgb;
        light = light*(1.-primary.a)+primary.rgb;
        float ring = 1.45*exp(-delta*37.)+.19*exp(-delta*4.);
        light += vec3(1.,.58,.31)*ring*(1.-.47*dir.x)*(1.-primary.a);
        light += vec3(.18,.043,.008)*exp(-delta*1.2)*escape*(1.-primary.a);
        light += vec3(.26,.095,.022)*exp(-abs(pos.y)*1.2)*smoothstep(3.5,8.,b);
        vec3 rgb = pow(1.-exp(-light*1.75),vec3(.77));
        gl_FragColor = vec4(rgb, alpha);
      }`
  })
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat)
  quad.frustumCulled = false
  scene.add(quad)
  let last = 0
  function draw (renderer: THREE.WebGLRenderer, zoom: number, alpha: number, moving: boolean, force: boolean, panX = 0, panY = 0) {
    const now = performance.now()
    if (!force && (!moving || now - last < 30)) return
    if (moving) uniforms.time.value += Math.min(.1, (now - last) / 1000)
    last = now
    const { clientWidth: w, clientHeight: h } = renderer.domElement
    uniforms.aspect.value.set(w, h).divideScalar(Math.min(w, h))
    uniforms.zoom.value = zoom * (.25 + .75 * alpha)
    uniforms.offset.value.set(2 * panX * alpha, -2 * panY * alpha)
    uniforms.alpha.value = alpha
    renderer.autoClear = alpha === 1
    renderer.render(scene, camera)
    renderer.autoClear = true
  }
  function rotate (dx: number, dy: number) {
    uniforms.elevation.value = THREE.MathUtils.clamp(uniforms.elevation.value + dy*.005, .025, Math.PI/2)
    uniforms.roll.value -= dx * .005
  }
  function reset () {
    uniforms.elevation.value = .12
    uniforms.roll.value = .135
  }
  return { draw, rotate, reset }
}

export { photonTable, createBlackHoleView }
