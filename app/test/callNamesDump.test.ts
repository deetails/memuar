import { expect, it } from 'vitest'
import { dumpDue, dumpTaken, formatNode, formatWindow, DUMP_EVERY_MS, DUMP_MAX } from '../src/main/callNames/dump'

it('writes the call tree’s shape without any title, value or description text', () => {
  const node = {
    r: 'AXTabGroup', s: 'AXSelected', i: 'tile-1', c: ['v5h6Xc'],
    d: 'Dana Smith, Computer audio unmuted, Active speaker', t: 'Dana Smith', v: 'Dana Smith', w: 320, h: 180,
    k: [{ r: 'AXStaticText', v: 'Dana Smith' }],
  }
  const text = [formatNode(node), ...formatWindow({ title: 'Zoom Meeting - Dana Smith', id: 'zm.window', tree: node }, 0)].join('\n')
  expect(text).not.toContain('Dana')
  expect(text).not.toContain('Zoom Meeting')
  expect(text).toContain('<text len=10>')
  expect(text).toContain('id=tile-1')
  expect(text).toContain('class=v5h6Xc')
  expect(text).toContain('depth=1')
  expect(text).toContain('mark=speaking')
  expect(text).toContain('mark=selected')
  expect(text).toContain('size=320x180')
})

it('dumps at most 30 times a meeting and about once every ten seconds', () => {
  let budget = { count: 0, at: 0 }
  expect(dumpDue(budget, 1000)).toBe(true)
  budget = dumpTaken(budget, 1000)
  expect(dumpDue(budget, 1000 + DUMP_EVERY_MS - 1)).toBe(false)
  expect(dumpDue(budget, 1000 + DUMP_EVERY_MS)).toBe(true)
  for (let i = budget.count; i < DUMP_MAX; i++) budget = dumpTaken(budget, 1_000_000)
  expect(budget.count).toBe(DUMP_MAX)
  expect(dumpDue(budget, 2_000_000)).toBe(false)
})
