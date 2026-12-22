/** Pure maths of the bead swarm: where the beads go and which stop of the page they belong to. */

export type Point = [x: number, y: number, z: number]

/**
 * Exactly `n` evenly packed points inside a flat shape that fits in [-w, w] by [-h, h].
 * `gap` is the distance between neighbours, so beads of half that size touch.
 */
export function fill(inside: (x: number, y: number) => boolean, n: number, w: number, h: number, layers = 1) {
  const cells = 200
  let hits = 0
  for (let i = 0; i < cells * cells; i++) {
    const x = (((i % cells) + 0.5) / cells) * 2 - 1
    const y = ((Math.floor(i / cells) + 0.5) / cells) * 2 - 1
    if (inside(x * w, y * h)) hits++
  }
  if (!hits) throw new Error('empty shape')
  const area = (hits / cells / cells) * 4 * w * h
  let gap = Math.sqrt((layers * area) / n / 0.866)
  let points: Point[] = []
  // thin shapes hold fewer beads than their area suggests: tighten until there is room for all
  for (;;) {
    points = []
    for (let layer = 0; layer < layers; layer++) {
      const rows = Math.ceil(h / (gap * 0.866))
      const columns = Math.ceil(w / gap)
      for (let r = -rows; r <= rows; r++) {
        for (let c = -columns; c <= columns; c++) {
          const x = (c + (r & 1) / 2 + layer / 2) * gap
          const y = (r + layer / 3) * gap * 0.866
          if (inside(x, y)) points.push([x, y, (layer - (layers - 1) / 2) * gap * 0.82])
        }
      }
    }
    if (points.length >= n) break
    gap *= 0.996
  }
  const extra = points.length / n
  return { gap, points: Array.from({ length: n }, (_, i) => points[Math.floor(i * extra)]) }
}

/** Page position as a stop number: whole while a section is held, a fraction while the next one slides in. */
export function where(y: number, tops: number[], view: number) {
  let i = tops.findLastIndex((top) => top <= y)
  if (i < 0) i = 0
  const next = tops[i + 1]
  return next === undefined ? i : i + Math.min(1, Math.max(0, 1 - (next - y) / view))
}
