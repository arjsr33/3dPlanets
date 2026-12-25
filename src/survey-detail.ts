import type { Block } from './survey-tiles.ts'
import { indexSurvey, type Selection, type Slice, type SurveyData } from './spatial.ts'

// During motion the GPU clips a stable preview immediately. Refine only
// after input quiets. At most one query runs and one newer view is retained.
export function surveyDetail (
  data: SurveyData, apply: (result: Selection, slice: Slice) => void,
  start = () => new Worker(new URL('./survey.worker.ts', import.meta.url), { type: 'module' })
) {
  const blocks: Block[] = []
  let worker: Worker | undefined
  let local: ReturnType<typeof indexSurvey> | undefined
  let latest: Slice | undefined
  let busy = false
  let timer: ReturnType<typeof setTimeout> | undefined

  function finish (result: Selection) {
    busy = false
    if (!latest) apply(result, current!)
    else if (!timer) run()
  }

  function fallback () {
    worker?.terminate()
    worker = undefined
    busy = false
    if (latest && !timer) run()
  }

  let current: Slice | undefined
  function run () {
    timer = undefined
    if (busy || !latest) return
    current = latest
    latest = undefined
    busy = true
    if (!worker) {
      local ??= indexSurvey({ ...data, blocks })
      finish(local(current))
      return
    }
    try {
      worker.postMessage(current)
    } catch {
      latest = current
      fallback()
    }
  }
  try {
    const thread = start()
    worker = thread
    thread.onmessage = ({ data }: MessageEvent<Selection>) => {
      if (worker === thread) finish(data)
    }
    const fail = (event: Event) => {
      if (worker !== thread) return
      event.preventDefault()
      if (busy) latest ??= current
      fallback()
    }
    thread.onerror = fail
    thread.onmessageerror = fail
    // Keep the originals for rendering, tracing a selected spine and fallback.
    const positions = data.positions.slice()
    const edges = data.edges.slice()
    thread.postMessage({ positions, edges, spinePoints: data.spinePoints }, [positions.buffer, edges.buffer])
  } catch {
    fallback()
  }

  const select = (slice: Slice) => {
    latest = slice
    clearTimeout(timer)
    timer = setTimeout(run, 115)
  }
  function append (block: Block) {
    blocks.push(block)
    if (!worker) return
    try {
      worker.postMessage(block)
    } catch {
      if (busy) latest ??= current
      fallback()
    }
  }
  return Object.assign(select, { append })
}
