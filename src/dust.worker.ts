import { dustPositions, type DustRequest } from './galactic-dust.ts'

self.onmessage = ({ data }: MessageEvent<DustRequest>) => {
  const points = dustPositions(data.width, data.start, data.count)
  self.postMessage(points, { transfer: [points.buffer] })
}
