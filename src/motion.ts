import { model } from './view.ts'
const system = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null
export const motion = model({ reduced: !!system?.matches, frozen: false })
system?.addEventListener('change', e => motion.update({ reduced: e.matches }))
export const reducedMotion = {
  get matches () { return motion.read().reduced || motion.read().frozen }
}
