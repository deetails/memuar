/**
 * The box the ink of an SVG path covers. Only the commands the brand outlines use are handled:
 * M L H V C S Q T Z, absolute and relative.
 */

type Box = { minX: number; minY: number; maxX: number; maxY: number }

/** The box of a path, without any transform applied. */
export function pathBox(d: string): Box {
  const tokens = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) ?? []
  let i = 0
  let command = 'M'
  let x = 0, y = 0, startX = 0, startY = 0
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  const keep = (px: number, py: number) => {
    if (px < minX) minX = px
    if (px > maxX) maxX = px
    if (py < minY) minY = py
    if (py > maxY) maxY = py
  }
  const number = () => parseFloat(tokens[i++])
  /** The box of a cubic curve from the current point to (x3, y3). */
  const curve = (x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) => {
    for (let t = 0; t <= 1; t += 0.05) {
      const u = 1 - t
      keep(u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3,
        u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3)
    }
  }
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i])) command = tokens[i++]
    const relative = command === command.toLowerCase()
    const letter = command.toUpperCase()
    if (letter === 'Z') { x = startX; y = startY; continue }
    if (letter === 'M') {
      const nx = number(), ny = number()
      x = relative ? x + nx : nx
      y = relative ? y + ny : ny
      if (!relative) { startX = x; startY = y }
      keep(x, y)
      command = relative ? 'l' : 'L'
      continue
    }
    if (letter === 'H') { const nx = number(); x = relative ? x + nx : nx; keep(x, y); continue }
    if (letter === 'V') { const ny = number(); y = relative ? y + ny : ny; keep(x, y); continue }
    if (letter === 'L') {
      const nx = number(), ny = number()
      x = relative ? x + nx : nx
      y = relative ? y + ny : ny
      keep(x, y)
      continue
    }
    if (letter === 'C') {
      const x1 = relative ? x + number() : number(), y1 = relative ? y + number() : number()
      const x2 = relative ? x + number() : number(), y2 = relative ? y + number() : number()
      const x3 = relative ? x + number() : number(), y3 = relative ? y + number() : number()
      curve(x, y, x1, y1, x2, y2, x3, y3)
      x = x3; y = y3
      keep(x, y)
      continue
    }
    if (letter === 'S') {
      const x2 = relative ? x + number() : number(), y2 = relative ? y + number() : number()
      const x3 = relative ? x + number() : number(), y3 = relative ? y + number() : number()
      curve(x, y, x, y, x2, y2, x3, y3)
      x = x3; y = y3
      keep(x, y)
      continue
    }
    if (letter === 'Q') {
      const x1 = relative ? x + number() : number(), y1 = relative ? y + number() : number()
      const x3 = relative ? x + number() : number(), y3 = relative ? y + number() : number()
      curve(x, y, x1, y1, x1, y1, x3, y3)
      x = x3; y = y3
      keep(x, y)
      continue
    }
    if (letter === 'T') {
      const x3 = relative ? x + number() : number(), y3 = relative ? y + number() : number()
      curve(x, y, x, y, x, y, x3, y3)
      x = x3; y = y3
      keep(x, y)
      continue
    }
    i++
  }
  return { minX, minY, maxX, maxY }
}
