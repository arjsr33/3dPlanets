import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { Explorer } from './explorer.tsx'

// Establish the canvas and form refs before initializing the Three.js scene.
const root = createRoot(document.getElementById('app')!)
flushSync(() => root.render(<Explorer />))
