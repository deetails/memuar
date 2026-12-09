import { beforeEach, expect, it, vi } from 'vitest'
import { createElement, useState, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Tour } from '../src/renderer/src/components/Tour'

vi.mock('react', async importOriginal => {
  const react = await importOriginal<typeof import('react')>()
  return { ...react, useState: vi.fn(react.useState) }
})
vi.mock('../src/renderer/src/components/Modal', () => ({
  Modal: ({ title, description, children }: { title: string; description?: string; children?: ReactNode }) =>
    createElement('div', { 'data-testid': 'product-tour', 'data-title': title, 'data-description': description }, children),
  ModalClose: () => null,
}))

beforeEach(() => vi.clearAllMocks())

/** The component's own state, so a card can be stepped through. */
function steps(start: number) {
  let index = start
  vi.mocked(useState).mockImplementation(((initial: any) =>
    [index, (next: any) => { index = typeof next === 'function' ? next(index) : next }] as any) as typeof useState)
  return { at: () => index }
}

const render = (onClose = vi.fn()) => renderToStaticMarkup(createElement(Tour, { onClose }))

it('shows one card at a time, with Skip and Next, and Done on the last', () => {
  const html = render()
  expect(html).toContain('Skip')
  expect(html).toContain('Next')
  expect(html).not.toContain('>Done<')
  // six cards, so six steps in the line under the text
  expect(html.match(/data-done/g) ?? []).toHaveLength(6)
})

it('the last card says Done instead of Next', () => {
  const s = steps(5)
  expect(s.at()).toBe(5)
  const html = render()
  expect(html).toContain('Done')
  expect(html).not.toContain('>Next<')
  // and Skip is still there
  expect(html).toContain('Skip')
})

it('the cards are in the interface language, not the English key', async () => {
  const { setLanguage } = await import('../src/shared/i18n')
  steps(0)
  setLanguage('ru')
  try {
    const html = render()
    expect(html).toContain('По умолчанию всё остаётся на этом компьютере')
    expect(html).toContain('Пропустить')
    expect(html).toContain('Далее')
    // the English key is not what the person reads
    expect(html).not.toContain('Everything stays on this computer')
  } finally { setLanguage('en') }
})
