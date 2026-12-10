import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { conversationReports, detectBoundaries } from '../src/main/notes/conversations'
import type { Llm } from '../src/main/notes/enhance'
import { openTemplates, resolveTemplate } from '../src/main/notes/templates'
import type { Segment } from '../src/main/store'
import type { SummaryTemplate } from '../src/shared/summaryTemplates'

const fields = { title: 'Synthetic session', prompt: 'Record decisions.', rules: [], participants: ['Alex'], peopleCount: 4, upperBound: true, multiSession: true, recap: false }
const template: SummaryTemplate = { ...fields, id: 'synthetic' }
const segment = (index: number, text = `Synthetic segment ${index}`): Segment => ({ id: index, meetingId: 'synthetic', track: 'them', startMs: index * 1000, endMs: index * 1000 + 900, speaker: null, text })

describe('summary templates', () => {
  it('matches substring and whole-title glob case-insensitively with manual precedence', () => {
    const exact: SummaryTemplate = { ...template, rules: [{ kind: 'contains', pattern: 'Занятие' }] }
    const mask: SummaryTemplate = { ...template, id: 'mask', rules: [{ kind: 'glob', pattern: 'занятие ?' }] }
    const general = { ...template, id: 'general' }
    expect(resolveTemplate([exact, mask, general], 'ЗАНЯТИЕ 4')).toBe(exact)
    expect(resolveTemplate([mask, exact, general], 'ЗАНЯТИЕ 4')).toBe(mask)
    expect(resolveTemplate([mask, exact, general], 'ЗАНЯТИЕ 44')).toBe(exact)
    expect(resolveTemplate([exact, mask, general], 'ЗАНЯТИЕ 4', 'mask')).toBe(mask)
    expect(resolveTemplate([exact, mask, general], 'ЗАНЯТИЕ 4', 'general')).toBe(general)
    expect(resolveTemplate([exact, mask, general], 'Other')).toBe(general)
  })

  it('loads ten localized starters, preserves originals and round trips local templates', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kefir-templates-'))
    try {
      let locale = 'ru'
      const bundled = join(__dirname, '../resources/templates')
      const library = openTemplates(dir, bundled, () => locale)
      expect(library.list()).toHaveLength(10)
      expect(library.list()[0].title).toBe('Общая встреча')
      locale = 'en'
      const original = library.list()[0]
      expect(original.title).toBe('General meeting')
      expect(library.list().every(value => value.title && value.description && value.prompt)).toBe(true)
      const saved = library.save({ ...original, ...fields })
      const recovered = library.import(library.export(saved.id))
      expect(recovered).toEqual({ ...saved, id: recovered.id })
      expect(recovered.id).not.toBe(saved.id)
      library.save({ ...fields, prompt: 'Changed copy' }, saved.id)
      expect(library.list().find(value => value.id === 'general')).toEqual(original)
      library.move(saved.id, -1)
      expect(openTemplates(dir, bundled, () => locale).list()[0].id).toBe(saved.id)
      library.remove(saved.id)
      expect(library.list().some(value => value.id === saved.id)).toBe(false)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('preserves built-in customizations and ordering across bundle updates until reset', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kefir-templates-'))
    try {
      const bundled = join(dir, 'bundled')
      const file = join(bundled, 'general.md')
      cpSync(join(__dirname, '../resources/templates'), bundled, { recursive: true })
      const originalFile = readFileSync(file, 'utf8')
      const custom = { ...fields, id: 'legacy-custom' }
      const order = [custom.id, 'tracking', 'general']
      writeFileSync(join(dir, 'library.json'), JSON.stringify({ custom: [custom], order }))
      const open = () => openTemplates(dir, bundled, () => 'en')
      const library = open()
      const editedFields = {
        ...fields, description: 'Local description', recap: true,
        rules: [{ kind: 'glob' as const, pattern: 'Synthetic ?' }],
      }
      const saved = library.save(editedFields, 'general')
      expect(saved).toEqual({ ...editedFields, id: 'general', builtin: true, customized: true })
      expect(open().list().slice(0, 3)).toEqual([custom, library.list()[1], saved])
      expect(resolveTemplate(open().list(), 'Synthetic 1')).toEqual(saved)
      expect(JSON.parse(library.export('general')).template).toEqual(editedFields)
      expect(readFileSync(file, 'utf8')).toBe(originalFile)

      const updatedTitle = 'Updated general meeting'
      writeFileSync(file, originalFile.replace('General meeting', updatedTitle))
      const updated = open()
      expect(updated.list()[2]).toEqual(saved)
      updated.save({ ...saved, description: '', peopleCount: undefined }, 'general')
      const cleared = open().list()[2]
      expect(cleared.description).toBeUndefined()
      expect(cleared.peopleCount).toBeUndefined()
      expect(cleared.prompt).toBe(fields.prompt)

      updated.remove('general')
      updated.reset(custom.id)
      expect(updated.list()[0]).toEqual(custom)
      expect(updated.list()[2]).toEqual(cleared)
      updated.reset('general')
      updated.reset('general')
      const restored = open().list()
      expect(restored.slice(0, 3).map(item => item.id)).toEqual(order)
      expect(restored[2]).toMatchObject({ title: updatedTitle, builtin: true })
      expect(restored[2].customized).toBeUndefined()
      expect(restored[2].description).toBeTruthy()
      expect(restored[2].prompt).not.toBe(fields.prompt)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('windows a synthetic transcript beyond 32K model tokens and keeps uncertain boundaries', async () => {
    const segments = Array.from({ length: 250 }, (_, index) => segment(index, 'Synthetic context '.repeat(50)))
    const chat = vi.fn(async (prompt: string) => JSON.stringify([60, 120, 180].filter(index => prompt.includes(`\n${index * 1000} `)).map(index => ({ ms: index * 1000, uncertain: index === 120 }))))
    const llm: Llm = { contextSize: 32_768, count: async values => values.map(value => Math.ceil(value.length / 3)), chat }
    const result = await detectBoundaries(segments, llm)
    expect(chat.mock.calls.length).toBeGreaterThan(1)
    expect(chat.mock.calls.every(([prompt]) => Math.ceil(prompt.length / 3) + 2048 < 32_768)).toBe(true)
    expect(result).toEqual([{ ms: 60_000, uncertain: false }, { ms: 120_000, uncertain: true }, { ms: 180_000, uncertain: false }])
  })

  it('runs detection before isolated reports and regenerates only changed ranges', async () => {
    const segments = Array.from({ length: 9 }, (_, index) => segment(index))
    const chat = vi.fn(async (prompt: string) => prompt.startsWith('Identify starts') ? '[{"ms":3000,"uncertain":true},{"ms":6000,"uncertain":false}]' : '## Decisions\n- Synthetic report')
    const llm: Llm = { contextSize: 32_768, count: async values => values.map(value => value.length), chat }
    const input = { template, segments, meeting: { title: 'Test', attendees: [] }, language: 'en', mine: '' }
    const first = await conversationReports(input, llm, () => {})
    expect(chat).toHaveBeenCalledTimes(4)
    expect(chat.mock.calls[1][0]).not.toContain('Synthetic segment 3')
    expect(chat.mock.calls[2][0]).toContain('Synthetic segment 3')
    expect(first.markdown).toContain('⚠')
    chat.mockClear()
    const changed = await conversationReports(input, llm, () => {}, { ...first, title: template.title, templateId: template.id }, [{ ms: 4000, uncertain: false }, { ms: 6000, uncertain: false }])
    expect(chat).toHaveBeenCalledTimes(2)
    expect(changed.reports[2]).toBe(first.reports[2])
    expect(changed.markdown).not.toContain('⚠')
  })
})
