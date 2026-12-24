import { indexSurvey, type Slice, type SurveyData } from './spatial.ts'

let query: ReturnType<typeof indexSurvey>
self.onmessage = ({ data }: MessageEvent<SurveyData | Slice>) => {
  if ('positions' in data) {
    query = indexSurvey(data)
    return
  }
  const result = query(data)
  self.postMessage(result, { transfer: [result.galaxies.buffer, result.filaments.buffer] })
}
