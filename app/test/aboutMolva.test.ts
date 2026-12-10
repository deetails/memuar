import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { AboutMolva } from '../src/renderer/src/components/AboutMolva'
import { formatLegalDocument, legalDocumentFile } from '../src/renderer/src/components/LegalDocument'
import { LEGAL_DOCS_DATE, productName } from '../src/shared/project'

vi.mock('../src/renderer/src/components/Modal', () => ({
  Modal: ({ title, children }: { title: string; children: ReactNode }) => createElement('section', { title }, children),
  ModalClose: () => null,
}))

it('attributes Yogurt and links to Gemma terms and the two local documents', () => {
  const html = renderToStaticMarkup(createElement(AboutMolva, { onClose: vi.fn() }))
  for (const label of [productName, 'Yogurt', 'Frigade', 'MIT', 'https://gemma.ai/resources/terms', 'about-privacy', 'about-terms', 'about-licenses']) {
    expect(html).toContain(label)
  }
  const source = readFileSync(join(__dirname, '../src/renderer/src/components/AboutMolva.tsx'), 'utf8')
  expect(source).not.toMatch(/\bMolva\b/)
})

it.each(['ru', 'en', 'fr'])('selects and expands the legal documents for %s', locale => {
  for (const kind of ['privacy', 'terms'] as const) {
    const file = legalDocumentFile(kind, locale)
    expect(file).toBe(`${kind}.${locale === 'ru' ? 'ru' : 'en'}.md`)
    const template = readFileSync(join(__dirname, '../resources/legal', file), 'utf8')
    expect(template).not.toContain(productName)
    expect(formatLegalDocument(template)).toContain(productName)
    expect(formatLegalDocument(template)).toContain(LEGAL_DOCS_DATE)
    expect(formatLegalDocument(template)).not.toMatch(/\{(?:app|date)\}/)
  }
})
