import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { hookNotes } from '../src/main/notes'
import { conversationReports, detectBoundaries, summaryTemplateRequest } from '../src/main/notes/conversations'
import { enhance, enhancePrompt, type Llm } from '../src/main/notes/enhance'
import { createQueue } from '../src/main/notes/queue'
import { checkTemplateTitle, openTemplates, peopleForMeeting, resolveTemplate, resolveTemplateChoice } from '../src/main/notes/templates'
import { openStore, type Meeting, type Segment } from '../src/main/store'
import type { SummaryTemplate } from '../src/shared/summaryTemplates'
import { diarizationLimit } from '../src/shared/titleRules'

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

  it('loads localized starters, preserves originals and round trips local templates', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kefir-templates-'))
    try {
      let locale = 'ru'
      const bundled = join(__dirname, '../resources/templates')
      const library = openTemplates(dir, bundled, () => locale)
      expect(library.list()).toHaveLength(11)
      expect(library.list()[0].title).toBe('Общая встреча')
      expect(library.list().find(value => value.id === 'long-meeting')?.title).toBe('Длинная встреча')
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

  it('uses recording length after title rules and explicit selections', () => {
    const general = { ...template, id: 'general' }
    const long = { ...template, id: 'long-meeting', multiSession: false }
    const byTitle: SummaryTemplate = { ...template, rules: [{ kind: 'contains', pattern: 'Training' }] }
    const list = [general, long, byTitle]
    expect(resolveTemplate(list, 'Ordinary', null, 89 * 60_000)).toBe(general)
    expect(resolveTemplate(list, '', null, 90 * 60_000)).toBe(long)
    expect(resolveTemplate(list, 'Training session', null, 170 * 60_000)).toBe(byTitle)
    expect(resolveTemplate(list, 'Training session', 'general', 170 * 60_000)).toBe(general)
    expect(resolveTemplate(list, 'Ordinary', 'long-meeting', 60_000)).toBe(long)
  })

  it('validates incoming template IDs and distinguishes Automatic from no selection override', () => {
    const list = () => [template]
    expect(summaryTemplateRequest(undefined, list)).toBeUndefined()
    expect(summaryTemplateRequest({ selection: null }, list)).toEqual({ selection: null })
    expect(summaryTemplateRequest({ selection: template.id }, list)).toEqual({ selection: template.id })
    expect(summaryTemplateRequest({ selection: 'missing' }, list)).toBe(false)
    expect(summaryTemplateRequest({ boundaries: [{ ms: -1, uncertain: false }] }, list)).toBe(false)
  })

  it('generates and saves the applied template across automatic and manual rewrites', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'kefir-template-run-'))
    const store = openStore(join(dir, 'synthetic.sqlite'))
    try {
      const templates = openTemplates(dir, join(__dirname, '../resources/templates'), () => 'en').list
      const long = templates().find(item => item.id === 'long-meeting')!
      const general = templates().find(item => item.id === 'general')!
      const durationMs = 170 * 60_000
      const m = store.createMeeting({ title: 'Synthetic', titleSource: 'user', startedAt: 1, endedAt: durationMs + 1, durationMs, eventId: null, app: null, attendees: [], state: 'stopped' })
      store.addSegments([{ ...segment(1), meetingId: m.id }])
      const chat = vi.fn(async (prompt: string) => prompt.includes(long.prompt) ? '## Detailed report\n- A synthetic decision.' : '## Standard report\n- A synthetic decision.')
      const llm: Llm = { contextSize: 32_000, count: async xs => xs.map(x => x.length), chat }
      let stop!: (meeting: Meeting) => void
      const notes = hookNotes({ store, templates, queue: createQueue({ recording: () => false, smallMac: false }), model: { llm: async () => llm },
        transcribed: async () => {}, language: () => 'en', onStop: fn => { stop = fn }, send: () => {}, changed: () => {} })
      const rewrite = async (selection: string | null) => {
        const request = summaryTemplateRequest({ selection }, templates)
        if (!request) throw new Error('Expected an accepted template request')
        await notes.writeAgain(m.id, '', true, request)
      }
      const check = (template: SummaryTemplate, selection: string | null | undefined, heading: string) => {
        const state = store.templateState(m.id)
        expect({ selection: state.selection, run: state.run && { title: state.run.title, templateId: state.run.templateId } })
          .toEqual({ selection, run: { title: template.title, templateId: template.id } })
        expect(state.run?.reason).toBeTruthy()
        expect(notes.view(m.id).appliedTemplate?.title).toBe(template.title)
        expect(store.notes(m.id).enhanced).toContain(heading)
      }

      stop(m)
      await notes.written(m.id)
      check(long, undefined, 'Detailed report')
      await rewrite('general')
      check(general, 'general', 'Standard report')
      await notes.writeAgain(m.id)
      check(general, 'general', 'Standard report')
      await rewrite(null)
      check(long, null, 'Detailed report')
      store.updateMeeting(m.id, { durationMs: 60_000 })
      await rewrite(null)
      check(general, null, 'Standard report')
      await rewrite('long-meeting')
      check(long, 'long-meeting', 'Detailed report')
    } finally { store.close(); rmSync(dir, { recursive: true, force: true }) }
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

  it('survives truncated, fenced and garbage boundary answers and keeps the complete objects', async () => {
    const segments = Array.from({ length: 6 }, (_, index) => segment(index))
    const withAnswer = (answer: string): Llm =>
      ({ contextSize: 32_768, count: async values => values.map(value => value.length), chat: async () => answer })
    const truncated = await detectBoundaries(segments, withAnswer('[{"ms":1000,"uncertain":false},{"ms":2000,"uncertain":true},{"ms":3000,"uncer'))
    expect(truncated).toEqual([{ ms: 1000, uncertain: false }, { ms: 2000, uncertain: true }])
    const fenced = await detectBoundaries(segments, withAnswer('Here you go:\n```json\n[{"ms":2000,"uncertain":false}]\n```\nDone.'))
    expect(fenced).toEqual([{ ms: 2000, uncertain: false }])
    const valid = await detectBoundaries(segments, withAnswer('[{"ms":3000,"uncertain":true}]'))
    expect(valid).toEqual([{ ms: 3000, uncertain: true }])
    await expect(detectBoundaries(segments, withAnswer('I cannot do that.'))).resolves.toEqual([])
  })

  it('keeps long diarized meetings and both templates from throwing, truncating the recap', async () => {
    const speakers = ['Speaker 1', 'Speaker 2', 'Speaker 3', 'Speaker 4', 'Speaker 5', 'Speaker 6', 'Speaker 7']
    const segments = Array.from({ length: 400 }, (_, index) => ({
      ...segment(index, `Synthetic statement ${index} with several concrete words about the plan and the numbers`),
      speaker: speakers[index % speakers.length],
    }))
    const long: SummaryTemplate = { ...template, id: 'long-meeting', multiSession: false, recap: false }
    const multi: SummaryTemplate = { ...template, id: 'multi-session', multiSession: true, recap: true }
    const chat = vi.fn(async (prompt: string) => {
      if (prompt.startsWith('Identify starts')) return '[{"ms":100000,"uncertain":false},{"ms":200000,"uncertain":false}]'
      if (prompt.startsWith('Write only the overall recap')) return 'Recap'
      if (prompt.includes('per-conversation report')) return '## Decisions\n- ' + 'detail '.repeat(20_000)
      return '## Decisions\n- Synthetic report'
    })
    const llm: Llm = { contextSize: 40_000, count: async values => values.map(value => value.length), chat }
    const multiInput = { template: multi, segments, meeting: { title: 'Long', attendees: [] }, language: 'en', mine: '' }
    const result = await conversationReports(multiInput, llm, () => {})
    expect(result.boundaries).toHaveLength(2)
    expect(result.reports.length).toBeGreaterThan(1)
    expect(result.markdown).toContain('Conversation')
    const longInput = { template: long, segments, meeting: { title: 'Long', attendees: [] }, language: 'en', mine: '' }
    await expect(enhance(longInput, llm, () => {})).resolves.toContain('Synthetic report')
  })

  it('uses the explicit title-rule order and reports why a template was chosen', () => {
    const general: SummaryTemplate = { ...template, id: 'general', rules: [] }
    const first: SummaryTemplate = { ...template, id: 'first', rules: [] }
    const second: SummaryTemplate = { ...template, id: 'second', rules: [] }
    const long: SummaryTemplate = { ...template, id: 'long-meeting', rules: [] }
    const rules = [
      { id: 'r1', kind: 'glob' as const, pattern: 'Клиент *', templateId: 'second' },
      { id: 'r2', kind: 'contains' as const, pattern: 'клиент', templateId: 'first' },
    ]
    const list = [general, first, second, long]
    const choice = resolveTemplateChoice(list, 'КЛИЕНТ 4', undefined, 0, rules)
    expect(choice.template.id).toBe('second')
    expect(choice.reason).toBe('rule')
    expect(choice.rule?.pattern).toBe('Клиент *')
    expect(resolveTemplate(list, 'КЛИЕНТ 4', undefined, 0, rules).id).toBe('second')
    expect(resolveTemplateChoice(list, 'Other', 'first', 0, rules)).toMatchObject({ reason: 'manual', template: { id: 'first' } })
    expect(resolveTemplateChoice(list, 'Other', undefined, 90 * 60_000, rules).reason).toBe('duration')
    expect(resolveTemplateChoice(list, 'Other', undefined, 0, rules)).toMatchObject({ reason: 'default', template: { id: 'general' } })
  })

  it('migrates per-template rules into one ordered list without changing the old result', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kefir-title-rules-'))
    try {
      const bundled = join(__dirname, '../resources/templates')
      const customA = { ...fields, id: 'custom-a', rules: [{ kind: 'contains' as const, pattern: 'Alpha' }, { kind: 'glob' as const, pattern: 'Beta*' }] }
      const customB = { ...fields, id: 'custom-b', rules: [{ kind: 'contains' as const, pattern: 'Gamma' }] }
      writeFileSync(join(dir, 'library.json'), JSON.stringify({ custom: [customA, customB], order: ['custom-b', 'custom-a', 'general'] }))
      const library = openTemplates(dir, bundled, () => 'en')
      const rules = library.titleRules()
      expect(rules.slice(0, 3).map(rule => [rule.templateId, rule.kind, rule.pattern, rule.participants, rule.peopleCount, rule.upperBound])).toEqual([
        ['custom-b', 'contains', 'Gamma', ['Alex'], 4, true],
        ['custom-a', 'contains', 'Alpha', ['Alex'], 4, true],
        ['custom-a', 'glob', 'Beta*', ['Alex'], 4, true],
      ])
      expect(JSON.parse(readFileSync(join(dir, 'library.json'), 'utf8')).titleRules).toEqual(rules)
      const list = library.list()
      for (const title of ['Gamma talk', 'Alpha event', 'Beta 7', 'Nothing']) expect(library.checkTitle(title, 0).templateId).toBe(resolveTemplate(list, title)?.id)
      expect(library.checkTitle('Gamma talk', 0)).toMatchObject({ templateId: 'custom-b', reason: 'rule', rule: { kind: 'contains', pattern: 'Gamma' } })
      expect(library.saveTitleRules([{ id: 'x', kind: 'contains', pattern: 'Alpha', templateId: 'custom-b' }])).toBe(true)
      expect(library.titleRules()).toEqual([{ id: 'x', kind: 'contains', pattern: 'Alpha', templateId: 'custom-b' }])
      expect(library.saveTitleRules([{ id: 'y', kind: 'contains', pattern: 'Alpha', templateId: 'missing' }])).toBe(false)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('copies template people onto rules stored before rules had them, once', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kefir-rule-people-'))
    try {
      const customA = { ...fields, id: 'custom-a' }
      writeFileSync(join(dir, 'library.json'), JSON.stringify({
        custom: [customA], order: ['custom-a'],
        titleRules: [{ id: 'r', kind: 'contains', pattern: 'Alpha', templateId: 'custom-a' }],
      }))
      const library = openTemplates(dir, join(__dirname, '../resources/templates'), () => 'en')
      expect(library.titleRules()).toEqual([{ id: 'r', kind: 'contains', pattern: 'Alpha', templateId: 'custom-a', participants: ['Alex'], peopleCount: 4, upperBound: true }])
      const saved = JSON.parse(readFileSync(join(dir, 'library.json'), 'utf8'))
      expect(saved.rulePeopleMigrated).toBe(true)
      // a cleared rule is not filled in again on the next start
      expect(library.saveTitleRules([{ id: 'r', kind: 'contains', pattern: 'Alpha', templateId: 'custom-a' }])).toBe(true)
      expect(openTemplates(dir, join(__dirname, '../resources/templates'), () => 'en').titleRules()).toEqual([{ id: 'r', kind: 'contains', pattern: 'Alpha', templateId: 'custom-a' }])
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('moves template participants and the count onto its rules without losing them', () => {
    const rule = { id: 'r', kind: 'contains' as const, pattern: 'Class', templateId: 'synthetic', participants: ['Maya'], peopleCount: 5, upperBound: true }
    const meeting = { eventId: 'event', attendees: [{ name: 'Ann Lee' }, { name: 'Maya' }] }
    expect(peopleForMeeting(rule, template, meeting)).toEqual({ knownParticipants: ['Maya', 'Ann Lee'], peopleCount: { count: 5, upperBound: true } })
    // no count on the rule: the invitees are an upper bound, and the owner is one of the people
    expect(peopleForMeeting(undefined, { ...template, peopleCount: undefined }, meeting)).toEqual({ knownParticipants: ['Alex', 'Ann Lee', 'Maya'], peopleCount: { count: 3, upperBound: true } })
    // the owner is already on a room's mic track, but not on a call's other-side track
    expect(diarizationLimit({ participants: [], peopleCount: 4, upperBound: true }, false)).toEqual({ count: 3, upperBound: true })
    expect(diarizationLimit({ participants: [], peopleCount: 4, upperBound: false }, true)).toEqual({ count: 4, upperBound: false })
    expect(diarizationLimit({ participants: [], upperBound: false }, true)).toBeUndefined()
  })

  it('tells the notes the participants and the speaker count from the rule and the calendar', () => {
    const prompt = enhancePrompt({
      title: 'Class', attendees: [{ name: 'Ann Lee', email: null }], mine: '', transcript: 'Them: Hello', language: 'en',
      knownParticipants: ['Maya', 'Ann Lee'], peopleCount: { count: 3, upperBound: true }, template,
    })
    expect(prompt).toContain('Known participants or groups: ["Maya","Ann Lee"]')
    expect(prompt).toContain('at most 3 participants including You')
    expect(prompt).toContain('Never assume everyone listed attended')
  })

  it('checks a title and falls back through duration and the general template', () => {
    const general: SummaryTemplate = { ...template, id: 'general', rules: [] }
    const long: SummaryTemplate = { ...template, id: 'long-meeting', rules: [] }
    const rules = [{ id: 'r', kind: 'contains' as const, pattern: 'Zeta', templateId: 'long-meeting' }]
    expect(checkTemplateTitle([general, long], 'Zeta call', 0, rules)).toMatchObject({ templateId: 'long-meeting', reason: 'rule' })
    expect(checkTemplateTitle([general, long], 'Other', 90 * 60_000, rules)).toMatchObject({ templateId: 'long-meeting', reason: 'duration' })
    expect(checkTemplateTitle([general, long], 'Other', 0, rules)).toMatchObject({ templateId: 'general', reason: 'default' })
  })
})
