import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { MARK, MARK_FIT, WORD } from '../src/shared/logo'
import { Logo, Wordmark } from '../src/renderer/src/components/Logo'

const svg = (name: string) => readFileSync(join(import.meta.dirname, '../build', name), 'utf8')
const paths = (text: string) => [...text.matchAll(/ d="([^"]+)"/g)].map(m => m[1])

it('uses the approved Molva mark and word outlines in the renderer and packaging', () => {
  expect(MARK).toBe(paths(svg('icon.svg'))[0])
  expect(paths(svg('logo.svg'))).toEqual([MARK])
  expect(paths(svg('wordmark.svg'))).toEqual([WORD])
  expect(paths(svg('icon.svg'))).toEqual([MARK])
  const lockup = renderToStaticMarkup(createElement(Wordmark, { height: 22 }))
  expect(paths(lockup)).toEqual([MARK, WORD])
  expect(lockup).toContain('viewBox="0 0 551.1821418826739 161"')
  expect(lockup).toContain('translate(-100.8945147679325 -97.32658227848104) scale(0.3603375527426161)')
})

it('keeps the small mark in its square and fills its canvas', () => {
  const corner = renderToStaticMarkup(createElement(Logo, { size: 18, className: 'corner-brand' }))
  expect(paths(corner)).toEqual([MARK])
  expect(corner).toContain('width="18" height="18"')
  expect(corner).toContain('fill="currentColor"')
  expect(corner).toContain(MARK_FIT)
})

it('the app tile is the forest green square with the white Molva mark', () => {
  const icon = svg('icon.svg')
  expect(icon).toContain('fill="#1B3325"')
  expect(icon).toContain('fill="#FFFFFF"')
  expect(icon).toContain('rx="185"')
})
