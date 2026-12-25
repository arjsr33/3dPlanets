import { decodeBase, type BaseRequest } from './survey-tiles.ts'

self.onmessage = ({ data }: MessageEvent<BaseRequest>) => {
  const result = decodeBase(data)
  self.postMessage(result, { transfer: [result.positions.buffer, result.edges.buffer] })
}
