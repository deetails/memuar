import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { LOCALES, setLanguage, t } from '../src/shared/i18n'
import type { FoundModels } from '../src/shared/models'
import { FoundModelsDialog, foundSize } from '../src/renderer/src/components/FoundModelsDialog'

vi.mock('../src/renderer/src/components/Modal', () => ({
  Modal: ({ title, description, children }: { title: string; description: string; children: ReactNode }) => createElement('section', {}, title, description, children),
  ModalClose: ({ children }: { children: ReactNode }) => createElement('button', {}, children),
}))

const found: FoundModels = {
  models: [
    { id: 'gemma-4-e4b', name: 'Gemma 4 E4B', source: '~/Library/Application Support/Yogurt/models/llm', bytes: 5_150_000_000 },
    { id: 'gigaam-v4-rnnt-punct', name: 'GigaAM v4 RNN-T (ru+en, punctuation)', source: '~/.cache/huggingface/hub', bytes: 247_000_000 },
  ],
}

const render = (value: FoundModels = found) => renderToStaticMarkup(createElement(FoundModelsDialog, { found: value, onAnswer: () => {} }))
afterEach(() => setLanguage('en'))

it('names the models it found, where they came from and how big they are', () => {
  const html = render()
  expect(html).toContain('Gemma 4 E4B')
  expect(html).toContain('~/Library/Application Support/Yogurt/models/llm')
  expect(html).toContain('5.2 GB')
  expect(html).toContain('GigaAM v4 RNN-T (ru+en, punctuation)')
  expect(html).toContain('~/.cache/huggingface/hub')
})

it('offers to use the copy or to download the model again', () => {
  const html = render()
  expect(html).toContain('Models found on this computer')
  expect(html).toContain('Use')
  expect(html).toContain('Download again')
})

it('shows sizes in local units', () => {
  expect(foundSize(0)).toBe('0 byte')
  expect(foundSize(333_590_944)).toBe('333.6 MB')
  expect(foundSize(5_150_000_000)).toBe('5.2 GB')
  setLanguage('de')
  expect(foundSize(5_150_000_000)).toContain('5,2')
})

it('translates its words in every locale', () => {
  for (const locale of LOCALES) {
    setLanguage(locale.id)
    const html = render()
    expect(html).toContain(t('Use'))
    expect(html).toContain(t('Download again'))
    expect(html).not.toContain('{percent}')
  }
})
