import { dustPositions, type DustRequest } from './galactic-dust.ts'

export function fillDust (request: DustRequest, ready: (points: Float32Array) => void) {
  let worker: Worker | undefined
  function fallback () {
    worker?.terminate()
    worker = undefined
    const { width, start, count } = request
    // Limit synchronous work in browsers with workers disabled.
    const points = new Float32Array(count * 3)
    let done = 0
    function chunk () {
      const size = Math.min(4096, count - done)
      points.set(dustPositions(width, start + done, size), done * 3)
      done += size
      if (done < count) requestAnimationFrame(chunk)
      else ready(points)
    }
    requestAnimationFrame(chunk)
  }
  try {
    worker = new Worker(new URL('./dust.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<Float32Array>) => {
      if (!worker) return
      worker.terminate()
      worker = undefined
      ready(data)
    }
    const fail = (event: Event) => {
      event.preventDefault()
      if (worker) fallback()
    }
    worker.onerror = fail
    worker.onmessageerror = fail
    worker.postMessage(request)
  } catch {
    fallback()
  }
}
