import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { MARK, MARK_FIT, WORD } from '../src/shared/logo'
import { Logo, Wordmark } from '../src/renderer/src/components/Logo'
import { pathBox } from './helpers/pathBox'

const svg = (name: string) => readFileSync(join(import.meta.dirname, '../build', name), 'utf8')
const paths = (text: string) => [...text.matchAll(/ d="([^"]+)"/g)].map(m => m[1])

/** The box a path's ink covers, with the transform of its path applied. */
const boxOf = (markup: string, index: number) => {
  const path = [...markup.matchAll(/<path([^>]*)>/g)][index]
  const d = path[1].match(/ d="([^"]+)"/)![1]
  const transform = path[1].match(/ transform="([^"]+)"/)?.[1] ?? ''
  const box = pathBox(d)
  const scale = transform.match(/scale\(([-\d.e]+)\)/)?.[1]
  const move = transform.match(/translate\(([-\d.e]+) ([-\d.e]+)\)/)
  const sx = scale ? Number(scale) : 1, sy = scale ? Number(scale) : 1
  const tx = move ? Number(move[1]) : 0, ty = move ? Number(move[2]) : 0
  return { minX: box.minX * sx + tx, maxX: box.maxX * sx + tx, minY: box.minY * sy + ty, maxY: box.maxY * sy + ty }
}

it('uses the Memuar mark and word outlines in the renderer and packaging', () => {
  expect(MARK).toBe(paths(svg('icon.svg'))[0])
  expect(paths(svg('logo.svg'))).toEqual([MARK])
  expect(paths(svg('wordmark.svg'))).toEqual([WORD])
  expect(paths(svg('icon.svg'))).toEqual([MARK])
  const lockup = renderToStaticMarkup(createElement(Wordmark, { height: 22 }))
  expect(paths(lockup)).toEqual([MARK, WORD])
  expect(lockup).toContain('aria-label="Memuar"')
  expect(lockup).toContain('viewBox="0 0 691.742 161"')
  expect(lockup).toContain('translate(60.550008 -4.72375) scale(0.183261)')
  expect(lockup).toContain('translate(209.47 0.91)')
})

it('the word stands to the right of the mark, without touching it', () => {
  const lockup = renderToStaticMarkup(createElement(Wordmark, { height: 22 }))
  const mark = boxOf(lockup, 0)
  const word = boxOf(lockup, 1)
  // the word is to the right of the mark, with a gap between them
  expect(word.minX).toBeGreaterThan(mark.maxX)
  // and the gap is a real one, not a hair's breadth
  expect(word.minX - mark.maxX).toBeGreaterThan(10)
  // the whole lockup stays on its canvas
  expect(mark.minX).toBeGreaterThanOrEqual(0)
  expect(word.maxX).toBeLessThanOrEqual(691.742)
  expect(mark.maxY).toBeLessThanOrEqual(161)
})

it('the mark and the word are the same height, as on the website', () => {
  const lockup = renderToStaticMarkup(createElement(Wordmark, { height: 22 }))
  const mark = boxOf(lockup, 0)
  const word = boxOf(lockup, 1)
  const markHeight = mark.maxY - mark.minY
  const wordHeight = word.maxY - word.minY
  expect(markHeight / wordHeight).toBeGreaterThan(0.9)
  expect(markHeight / wordHeight).toBeLessThan(2)
})

it('keeps the small mark in its square and fills its canvas', () => {
  const corner = renderToStaticMarkup(createElement(Logo, { size: 18, className: 'corner-brand' }))
  expect(paths(corner)).toEqual([MARK])
  expect(corner).toContain('width="18" height="18"')
  expect(corner).toContain('fill="currentColor"')
  expect(corner).toContain(MARK_FIT)
})

it('the app tile is the forest green square with the white Memuar mark', () => {
  const icon = svg('icon.svg')
  expect(icon).toContain('fill="#1B3325"')
  expect(icon).toContain('fill="#FFFFFF"')
  expect(icon).toContain('rx="185"')
})
