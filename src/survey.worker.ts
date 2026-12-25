import type { Block } from './survey-tiles.ts'
import { indexSurvey, type Slice, type SurveyData } from './spatial.ts'

const blocks: Block[] = []
let query: ReturnType<typeof indexSurvey>
self.onmessage = ({ data }: MessageEvent<SurveyData | Slice | Block>) => {
  if ('tile' in data) {
    blocks.push(data)
    return
  }
  if ('positions' in data) {
    query = indexSurvey({ ...data, blocks })
    return
  }
  const result = query(data)
  self.postMessage(result, { transfer: [result.galaxies.buffer, result.filaments.buffer] })
}
