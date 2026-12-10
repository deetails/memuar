import type { AxNode, AxWindow } from './parse'

/**
 * The diagnostic dump of a call window's accessibility tree (YOGURT_CALLNAMES_DUMP=1). It keeps the shape only:
 * roles, subroles, identifiers, DOM classes, depth, child count, sizes and speaking/selected/muted marks. Every
 * title, value and description becomes a length, so no names of people ever reach the file.
 */
export type DumpBudget = { count: number; at: number }
export const DUMP_EVERY_MS = 10_000
export const DUMP_MAX = 30

export function dumpDue(budget: DumpBudget, now: number): boolean {
  return budget.count < DUMP_MAX && (budget.count === 0 || now - budget.at >= DUMP_EVERY_MS)
}

export function dumpTaken(budget: DumpBudget, now: number): DumpBudget {
  return { count: budget.count + 1, at: now }
}

function marks(node: AxNode): string[] {
  const words = [node.s, node.i, node.d, node.t, node.v, ...(node.c ?? [])].filter((x): x is string => !!x).join(' ').toLowerCase()
  const out: string[] = []
  if (/active speaker|speaking|talking|говорит|говорящ|sprechen|spricht|hablando|orador|parle|spreek|talar|発言|发言/.test(words)) out.push('speaking')
  if (/selected|is-selected|aria-selected|выбран|выдел|ausgewählt|seleccionad|sélectionn|selezionat|選択|选中/.test(words)) out.push('selected')
  if (/muted|mute|stumm|silenciad|sourdine|mitt|微音|静音/.test(words)) out.push('muted')
  return out
}

export function formatNode(node: AxNode, depth = 0): string[] {
  const bits = [
    `${'  '.repeat(depth)}${node.r || '?'}`,
    ...(node.s ? [`subrole=${node.s}`] : []),
    ...(node.i ? [`id=${node.i}`] : []),
    ...(node.c?.length ? [`class=${node.c.join('.')}`] : []),
    `depth=${depth}`,
    `children=${node.k?.length ?? 0}`,
    ...(node.w !== undefined || node.h !== undefined ? [`size=${node.w ?? '?'}x${node.h ?? '?'}`] : []),
    ...marks(node).map(mark => `mark=${mark}`),
    ...(node.t !== undefined ? [`title=<text len=${node.t.length}>`] : []),
    ...(node.v !== undefined ? [`value=<text len=${node.v.length}>`] : []),
    ...(node.d !== undefined ? [`description=<text len=${node.d.length}>`] : []),
  ]
  return [bits.join(' '), ...(node.k ?? []).flatMap(child => formatNode(child, depth + 1))]
}

export function formatWindow(window: AxWindow, index: number): string[] {
  return [
    `window ${index + 1}: title=<text len=${(window.title ?? '').length}>${window.id ? ` id=${window.id}` : ''}${window.minimized ? ' minimized' : ''}`,
    ...formatNode(window.tree, 0),
  ]
}
