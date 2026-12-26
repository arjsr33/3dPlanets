interface Box { x: number, y: number, w: number, h: number }

interface Label {
  button: HTMLButtonElement
  halfWidth: number
  x: number
  y: number
  radius: number
  column?: number
  row?: number
  leader?: number
  below?: boolean
}

// Projected body disks and accepted labels share a pool of occupied boxes.
// Settle collisions before touching the DOM. Keep the same preference order
// (above, below, either side, then more distant rows) on successive frames.
export class SolarLabels {
  private readonly labels = new WeakMap<HTMLButtonElement, Label>()
  private readonly primary: Label[] = []
  private readonly secondary: Label[] = []
  private readonly boxes: Box[] = []
  private count = 0

  begin () {
    this.count = this.primary.length = this.secondary.length = 0
  }

  reserve (x: number, y: number, w: number, h: number) {
    const box = this.boxes[this.count] ??= { x, y, w, h }
    this.count++
    box.x = x
    box.y = y
    box.w = w
    box.h = h
  }

  add (button: HTMLButtonElement, x: number, y: number, radius: number, secondary = false) {
    let label = this.labels.get(button)
    if (!label) {
      label = { button, halfWidth: Math.max(13, button.textContent.length * 4 + 3), x, y, radius }
      this.labels.set(button, label)
    }
    label.x = x
    label.y = y
    label.radius = radius
    if (secondary) this.secondary.push(label)
    else this.primary.push(label)
    this.reserve(x, y, radius, radius)
  }

  draw (width: number, height: number) {
    for (const label of this.primary) this.place(label, width, height, height)
    for (const label of this.secondary) this.place(label, width, height, label.radius + 22)
  }

  private place (label: Label, width: number, height: number, limit: number) {
    const { halfWidth, radius, y, button } = label
    const x = Math.max(halfWidth, Math.min(width - halfWidth, label.x))
    const first = Math.ceil(radius) + 15
    for (let gap = first; gap < limit; gap += 26) {
      const side = gap + halfWidth - 5
      for (let slot = 0; slot < (gap === first ? 4 : 2); slot++) {
        const column = slot === 2 ? x - side : slot === 3 ? x + side : x
        const row = slot === 0 ? y - gap : slot === 1 ? y + gap : y
        if (row < 13 || row > height - 13 || column < halfWidth || column > width - halfWidth) continue
        if (this.overlaps(column, row, halfWidth)) continue
        this.reserve(column, row, halfWidth, 13)
        if (button.hidden) button.hidden = false
        if (label.column !== column || label.row !== row) {
          button.style.transform = `translate3d(${column}px, ${row}px, 0) translate(-50%, -50%)`
          label.column = column
          label.row = row
        }
        const leader = Math.round(gap - radius - 15)
        if (leader !== label.leader) {
          button.style.setProperty('--leader', String(leader))
          label.leader = leader
        }
        const below = row > y
        if (label.below !== below) {
          button.classList.toggle('below', below)
          label.below = below
        }
        return
      }
    }
    if (!button.hidden) button.hidden = true
  }

  private overlaps (x: number, y: number, halfWidth: number) {
    for (let i = 0; i < this.count; i++) {
      const box = this.boxes[i]
      if (Math.abs(box.x - x) < box.w + halfWidth && Math.abs(box.y - y) < box.h + 13) return true
    }
    return false
  }
}
