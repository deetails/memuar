import { describe, expect, it } from 'vitest'
import { codeOf, type EntityKind, type ResolvedEntity } from '../src/shared/mask/codes'
import { dictionaryOf } from '../src/shared/mask/dictionaries'
import { maskText, maskTranscript, type EntityResolver, type MaskerInit, type MaskLine, type MaskDecisions } from '../src/shared/mask/mask'
import { unmaskText } from '../src/shared/mask/unmask'

/**
 * The engine's own tests, on made-up people and companies only: Анна Петрова, Иван, ООО «Ромашка», Nordvik,
 * anna@example.com, +7 900 000-00-00. Nothing here is a real meeting, a real person or a real transcript.
 */

// a table like the real one (main/mask/store.ts), as a plain map: same key, same code, across meetings
const table = new Map<string, ResolvedEntity>()
let next = 0
const resolver: EntityResolver = (kind, key, value, aliases = []) => {
  for (const k of [key, ...aliases]) { const hit = table.get(k); if (hit) return hit }
  const entity: ResolvedEntity = { id: `entity-${++next}`, kind, number: next, value }
  table.set(key, entity)
  for (const a of aliases) table.set(a, entity)
  void value
  return entity
}
const valueOf = (kind: EntityKind, number: number): string | null => [...table.values()].find((e) => e.kind === kind && e.number === number)?.value ?? null

const facts = {
  title: 'Обсуждение контракта',
  attendees: [{ name: 'Анна Петрова', email: 'anna@example.com' }],
  myName: 'Иван Смирнов',
  people: [{ name: 'Мария Ковалёва', email: 'maria@nordvik.example' }],
  speakers: ['Борис Кузнецов'],
}

const lines = (): MaskLine[] => [
  { speaker: 'Борис Кузнецов', text: 'Борис Кузнецов: Анна Петрова сказала, что Ваня приедет завтра к Ане' },
  { speaker: null, text: 'Мария писала с anna@example.com и звонила по +7 900 000-00-00' },
  { speaker: null, text: 'Мы работаем с ООО «Ромашка» из Москвы, офис на ул. Ленина, дом 12' },
  { speaker: null, text: 'Клиент Nordvik прислал ссылку https://nordvik.example/offer и написал @nordvik_support' },
  { speaker: null, text: 'Сумма контракта 500 тысяч рублей, а бюджет 1.2 млн утверждён' },
  { speaker: null, text: 'Записали всё в Notion, обсуждали ChatGPT, ElevenLabs и Zoom' },
  { speaker: null, text: 'Ане позвонил Александр, спросил про Шевченко из Твери' },
  { speaker: null, text: 'Anna Petrova и Ivan Smirnov должны подписать документы' },
]

const init = (over: Partial<MaskerInit> = {}, decisions?: MaskDecisions): MaskerInit => ({
  facts,
  options: { language: 'ru', codeLanguage: 'ru', showAmounts: true, doubtful: 'ask', keepWords: [] },
  resolver,
  ...(decisions ? { decisions } : {}),
  ...over,
})

describe('mask engine', () => {
  it('has the shipped RU and EN dictionaries', () => {
    expect(dictionaryOf('ru')).toBeDefined()
    expect(dictionaryOf('en')).toBeDefined()
    expect(dictionaryOf('de')).toBeUndefined()
  })

  it('hides every name it knows: calendar, speakers, the person, the people table, the dictionary, in cases, diminutives and transliteration', () => {
    const result = maskTranscript(lines(), init())
    const text = result.lines.map((l) => `${l.speaker ?? ''} ${l.text}`).join('\n')
    for (const leaked of ['Анн', 'Петров', 'Иван', 'Смирнов', 'Мария', 'Ковалёв', 'Борис', 'Кузнецов', 'Александр', 'Шевченко', 'Vanya', 'Ivan', 'Anna', 'Petrova', 'Smirnov', 'anna@example.com', '+7 900', 'nordvik.example/offer', '@nordvik_support', 'Ромашка', 'Москв', 'Ленина', 'Твер']) {
      expect(text).not.toContain(leaked)
    }
    // the codes it got, in Russian labels
    expect(text).toContain('[Человек-')
    expect(text).toContain('[Компания-')
    expect(text).toContain('[Место-')
    expect(text).toContain('[Email-')
    expect(text).toContain('[Телефон-')
    expect(text).toContain('[Ссылка-')
    expect(text).toContain('[Другое-')
    // brands and ordinary words stay
    for (const kept of ['Notion', 'ChatGPT', 'ElevenLabs', 'Zoom', 'завтра', 'контракта']) expect(text).toContain(kept)
  })

  it('counts what it hid, and only in numbers', () => {
    const result = maskTranscript(lines(), init())
    expect(result.counts.people).toBeGreaterThanOrEqual(6)
    expect(result.counts.companies).toBeGreaterThanOrEqual(1)
    expect(result.counts.contacts).toBeGreaterThanOrEqual(3)
    expect(result.counts.places).toBeGreaterThanOrEqual(3)
    expect(result.counts.cutLines).toBe(0)
    // findings carry the word, the code, the source and the count
    const calendar = result.findings.find((f) => f.value === 'Анна Петрова')
    expect(calendar).toMatchObject({ source: 'calendar', category: 'people', doubtful: false, highlightOnly: false })
    expect(calendar!.code).toBe(codeOf('person', Number(calendar!.code.match(/\d+/)![0]), 'ru'))
    expect(result.findings.find((f) => f.source === 'speaker')?.value).toBe('Борис Кузнецов')
    expect(result.findings.find((f) => f.source === 'myName')?.value).toBe('Иван Смирнов')
    expect(result.findings.find((f) => f.source === 'people')?.value).toBe('Мария Ковалёва')
    expect(result.findings.find((f) => f.source === 'dictionary')?.value).toBe('Александр')
  })

  it('the same person gets the same code in every meeting', () => {
    const first = maskTranscript(lines(), init())
    const again = maskTranscript([{ speaker: null, text: 'Анна Петрова снова на связи' }], init())
    const codeOfAnna = (r: typeof first) => r.findings.find((f) => f.value === 'Анна Петрова')!.code
    expect(codeOfAnna(again)).toBe(codeOfAnna(first))
    // the two masked texts read the same for the same person
    const code = again.lines[0].text.match(/\[Человек-\d+\]/)![0]
    expect(code).toBe(codeOfAnna(again))
  })

  it('sums stay visible by default and hide when the person turned that off', () => {
    const visible = maskTranscript(lines(), init())
    expect(visible.lines.map((l) => l.text).join(' ')).toContain('500 тысяч рублей')
    const hidden = maskTranscript(lines(), init({ options: { language: 'ru', codeLanguage: 'ru', showAmounts: false, doubtful: 'ask', keepWords: [] } }))
    const text = hidden.lines.map((l) => l.text).join(' ')
    expect(text).not.toContain('500 тысяч')
    expect(text).toContain('[Сумма-')
    expect(hidden.counts.amounts).toBeGreaterThanOrEqual(1)
  })

  it('an unknown name is a question, never a replacement on its own', () => {
    const result = maskTranscript([{ speaker: null, text: 'Клиент Nordvik прислал оффер' }], init())
    const text = result.lines[0].text
    expect(text).toContain('Nordvik')
    const latin = result.findings.find((f) => f.value === 'Nordvik')
    expect(latin).toMatchObject({ doubtful: true, highlightOnly: true, category: 'company', check: 'latin' })
    expect(result.counts.attention).toBe(1)
  })

  it('brands are not questions', () => {
    const result = maskTranscript([{ speaker: null, text: 'Мы используем ChatGPT и ElevenLabs' }], init())
    expect(result.findings.filter((f) => f.doubtful)).toEqual([])
    expect(result.lines[0].text).toContain('ChatGPT')
  })

  it('a hidden answer replaces the word, a kept one closes the question and keeps it', () => {
    const find = () => maskTranscript([{ speaker: null, text: 'Клиент Nordvik прислал оффер' }], init())
    const id = find().findings.find((f) => f.value === 'Nordvik')!.id
    const hidden = maskTranscript([{ speaker: null, text: 'Клиент Nordvik прислал оффер' }], init({}, { hide: [id], keep: [], brand: [], marks: [] }))
    expect(hidden.lines[0].text).not.toContain('Nordvik')
    expect(hidden.lines[0].text).toContain('[Компания-')
    expect(hidden.counts.attention).toBe(0)
    const kept = maskTranscript([{ speaker: null, text: 'Клиент Nordvik прислал оффер' }], init({}, { hide: [], keep: [id], brand: [], marks: [] }))
    expect(kept.lines[0].text).toContain('Nordvik')
    expect(kept.counts.attention).toBe(0)
  })

  it('a manual mark hides exactly those words under the chosen category', () => {
    const result = maskTranscript([{ speaker: null, text: 'Проект Феникс запускается в мае' }], init({}, { hide: [], keep: [], brand: [], marks: [{ text: 'Феникс', category: 'company' }] }))
    expect(result.lines[0].text).not.toContain('Феникс')
    expect(result.lines[0].text).toContain('[Компания-')
    expect(result.findings.find((f) => f.source === 'manual')?.value).toBe('Феникс')
  })

  it('keep-words are never hidden', () => {
    const result = maskTranscript([{ speaker: null, text: 'Анна Петрова и Кворум согласовали план' }], init({ options: { language: 'ru', codeLanguage: 'ru', showAmounts: true, doubtful: 'ask', keepWords: ['Кворум'] } }))
    const text = result.lines[0].text
    expect(text).toContain('Кворум')
    expect(text).not.toContain('Анна')
  })

  it('in "cut" mode a questionable line is cut whole, with the marker and the count', () => {
    const result = maskTranscript([{ speaker: null, text: 'Клиент Nordvik прислал оффер' }, { speaker: 'Борис Кузнецов', text: 'Ваня приедет завтра' }], init({ options: { language: 'ru', codeLanguage: 'ru', showAmounts: true, doubtful: 'cut', keepWords: [] } }))
    expect(result.lines[0].text).toBe('[реплика скрыта]')
    expect(result.lines[0].speaker).toBeNull()
    expect(result.lines[1].text).not.toContain('[реплика скрыта]')
    expect(result.counts.cutLines).toBe(1)
    expect(result.counts.attention).toBe(0)
  })

  it('English labels when the code language is not Russian', () => {
    const result = maskTranscript([{ speaker: null, text: 'Анна Петрова звонила' }], init({ options: { language: 'ru', codeLanguage: 'en', showAmounts: true, doubtful: 'ask', keepWords: [] } }))
    expect(result.lines[0].text).toContain('[Person-')
  })

  it('English text: names from the dictionary and known people hide, brands stay', () => {
    const en = maskText('John Smith works at Nordvik. Anna Petrova called about the Zoom call', init({
      facts: { ...facts, myName: 'Ivan Smirnov', attendees: [{ name: 'Anna Petrova', email: 'anna@example.com' }], people: [], speakers: [] },
      options: { language: 'en', codeLanguage: 'en', showAmounts: true, doubtful: 'ask', keepWords: [] },
    }))
    const text = en.text
    expect(text).not.toContain('John')
    expect(text).not.toContain('Anna')
    expect(text).not.toContain('Petrova')
    expect(text).toContain('Zoom')
    // Nordvik and Smith are unknown capitalized words: questions, never silent replacements
    expect(en.findings.find((f) => f.value === 'Nordvik')?.doubtful).toBe(true)
    expect(en.findings.find((f) => f.value === 'Smith')?.doubtful).toBe(true)
    expect(text).toContain('Nordvik')
    expect(text).toContain('Smith')
  })

  it('German and French: no dictionary, so capitalized words are only highlighted until the person hides them', () => {
    const de = maskText('Hans bespricht das Projekt mit Greta und Müller', init({
      facts: { ...facts, myName: '', attendees: [], people: [], speakers: [] },
      options: { language: 'de', codeLanguage: 'en', showAmounts: true, doubtful: 'ask', keepWords: [] },
    }))
    expect(de.text).toContain('Hans')
    expect(de.text).toContain('Greta')
    // a sentence-initial capital means nothing; mid-sentence ones are questions
    expect(de.findings.filter((f) => f.doubtful && f.highlightOnly).map((f) => f.value).sort()).toEqual(['Greta', 'Müller', 'Projekt'])
    expect(de.counts.attention).toBeGreaterThanOrEqual(2)
    const id = de.findings.find((f) => f.value === 'Greta')!.id
    const decided = maskText('Hans bespricht das Projekt mit Greta und Müller', init({
      facts: { ...facts, myName: '', attendees: [], people: [], speakers: [] },
      options: { language: 'de', codeLanguage: 'en', showAmounts: true, doubtful: 'ask', keepWords: [] },
    }, { hide: [id], keep: [], brand: [], marks: [] }))
    expect(decided.text).not.toContain('Greta')
    expect(decided.text).toContain('Hans')
  })

  it('contacts and birth dates hide in every language', () => {
    const en = maskText('Call +1 415 555 0100 or write to john@example.net, born 12 мая 1990, meeting on 03.05.2027', init({
      facts: { ...facts, myName: '', attendees: [], people: [], speakers: [] },
      options: { language: 'de', codeLanguage: 'en', showAmounts: true, doubtful: 'ask', keepWords: [] },
    }))
    const text = en.text
    expect(text).not.toContain('415 555')
    expect(text).not.toContain('john@example')
    expect(text).not.toContain('1990')
    expect(text).not.toContain('03.05.2027')
    expect(text).toContain('[Phone-')
    expect(text).toContain('[Email-')
    expect(text).toContain('[Other-')
  })

  it('unmask restores the initial form and leaves unknown codes as they are', () => {
    // a declined mention: the entity's value is the nominative, so the answer reads "Напомните Иван"
    const masked = maskTranscript([{ speaker: null, text: 'Мария писала Анне Петровой' }], init())
    const code = masked.lines[0].text.match(/\[Человек-\d+\]/)![0]
    const restored = unmaskText(`Напомните ${code} про договор, а также [Человек-99] и [Person-7]`, (kind, number) => {
      const entity = [...table.entries()].find(([, e]) => e.kind === kind && e.number === number)
      return entity ? 'Анна Петрова' : null
    })
    expect(restored.text).toContain('Напомните Анна Петрова про договор')
    expect(restored.restored).toBe(1)
    expect(restored.unknownCodes).toEqual(['[Человек-99]', '[Person-7]'])
    // codes in either language's words restore
    const en = unmaskText(code.replace('Человек', 'Person'), (kind, number) => (kind === 'person' ? 'Анна Петрова' : null))
    expect(en.restored).toBe(1)
    // an entity that will not open stays as its code
    const sealed = unmaskText(code, () => 'unavailable')
    expect(sealed.text).toContain(code)
    expect(sealed.unavailable).toBe(1)
  })

  it('a two-hour meeting masks in well under a second per hundred lines', () => {
    const base = lines()
    const twoHours: MaskLine[] = Array.from({ length: 2000 }, (_, i) => ({ speaker: base[i % base.length].speaker, text: `${base[i % base.length].text} — реплика ${i}` }))
    const started = performance.now()
    const result = maskTranscript(twoHours, init())
    const ms = performance.now() - started
    expect(result.lines).toHaveLength(2000)
    // generous margin for slow runners: the reference budget is seconds, this must be far under it
    expect(ms).toBeLessThan(10_000)
    // still correct at the end
    expect(result.lines[1999].text).not.toContain('Анна')
  })
})
