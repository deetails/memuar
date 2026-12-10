import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SummaryTemplate, TemplateFields } from '../../shared/summaryTemplates'

const starters = ['general', 'tracking', 'client-consulting', 'custdev', 'team-sync', 'one-on-one', 'hiring', 'lecture', 'mastermind', 'multi-session']
const fold = (value: string) => value.normalize('NFKC').toLowerCase()

export function resolveTemplate(list: SummaryTemplate[], title: string, selection?: string | null) {
  const general = list.find(template => template.id === 'general')
  if (selection != null) return list.find(template => template.id === selection) ?? general
  const normalized = fold(title)
  return (normalized && list.find(template => template.rules.some(({ kind, pattern }) => {
    const value = fold(pattern)
    if (kind === 'contains') return normalized.includes(value)
    // Wildcards are matched in order. All other characters are literal.
    const matches = (line: string, mask: string) => {
      let i = 0, j = 0, star = -1, retry = 0
      while (i < line.length) {
        if (mask[j] === '*') { star = j++; retry = i }
        else if (mask[j] === '?' || mask[j] === line[i]) { i++; j++ }
        else if (star !== -1) { j = star + 1; i = ++retry }
        else return false
      }
      while (mask[j] === '*') j++
      return j === mask.length
    }
    return matches(normalized, value)
  }))) || general
}

function starter(root: string, id: string, locale: string): SummaryTemplate {
  const raw = readFileSync(join(root, `${id}.md`), 'utf8').replace(/\r\n/g, '\n')
  const [, front, body] = raw.split(/^---\s*$/m)
  const lang = locale === 'ru' ? 'ru' : 'en'
  const field = (name: string) => front.match(new RegExp(`^${name}:\\n((?:  .+\\n)+)`, 'm'))?.[1] ?? ''
  const localized = (name: string, code: string) => field(name).match(new RegExp(`^  ${code}: (.+)$`, 'm'))?.[1] ?? ''
  const prompt = body.split(/^# (?:ru|en)\s*$/m)[lang === 'ru' ? 1 : 2].trim()
  const patterns = ['ru', 'en'].flatMap(code => localized('match', code).slice(1, -1).split(',').map(value => value.trim().replace(/^"|"$/g, '')).filter(Boolean))
  return {
    id, builtin: true, title: localized('title', lang), description: localized('description', lang), prompt,
    rules: [...new Set(patterns)].map(pattern => ({ kind: 'contains', pattern })), participants: [], upperBound: false,
    multiSession: /^multi_session: true$/m.test(front), recap: id === 'multi-session',
  }
}

export function templateFields(raw: unknown): TemplateFields {
  const fail = () => { throw new Error('Invalid summary template') }
  if (!raw || typeof raw !== 'object') return fail()
  const input = raw as Partial<TemplateFields>
  const text = (value: unknown, max: number) => {
    if (typeof value !== 'string' || !value.trim() || value.length > max) return fail()
    return value.trim()
  }
  const { rules, participants, peopleCount, multiSession, recap, upperBound } = input
  if (!Array.isArray(rules) || rules.length > 50 || !Array.isArray(participants) || participants.length > 100) return fail()
  if (peopleCount !== undefined && (!Number.isInteger(peopleCount) || peopleCount < 1 || peopleCount > 100)) return fail()
  if ([multiSession, recap, upperBound].some(value => typeof value !== 'boolean')) return fail()
  return {
    title: text(input.title, 120), prompt: text(input.prompt, 12_000),
    rules: rules.map(rule => {
      if (rule?.kind !== 'contains' && rule?.kind !== 'glob') return fail()
      return { kind: rule.kind, pattern: text(rule.pattern, 200) }
    }),
    participants: participants.map(person => text(person, 120)), peopleCount,
    multiSession: !!multiSession, recap: !!recap, upperBound: !!upperBound,
  }
}

export function openTemplates(dir: string, bundled: string, locale: () => string) {
  const file = join(dir, 'library.json')
  const builtin = new Map<string, SummaryTemplate[]>()
  const read = (): { custom: SummaryTemplate[]; order: string[] } => existsSync(file)
    ? JSON.parse(readFileSync(file, 'utf8')) : { custom: [], order: [] }
  const write = (data: ReturnType<typeof read>) => {
    mkdirSync(dir, { recursive: true })
    writeFileSync(`${file}.tmp`, JSON.stringify(data, null, 2), { mode: 0o600 })
    renameSync(`${file}.tmp`, file)
  }
  const list = () => {
    const { custom, order } = read()
    const language = locale() === 'ru' ? 'ru' : 'en'
    let originals = builtin.get(language)
    if (!originals) {
      originals = starters.map(id => starter(bundled, id, language))
      builtin.set(language, originals)
    }
    const all = new Map([...custom, ...originals].map(template => [template.id, template]))
    return [...new Set([...order, ...all.keys()])].flatMap(id => all.get(id) ?? [])
  }
  const save = (raw: unknown, id?: string) => {
    const data = read()
    const index = data.custom.findIndex(template => template.id === id)
    if (id !== undefined && index < 0) throw new Error('Only local templates can be edited')
    const saved = { ...templateFields(raw), id: id ?? randomUUID() }
    if (index < 0) {
      data.custom.unshift(saved)
      data.order.unshift(saved.id)
    } else data.custom[index] = saved
    write(data)
    return saved
  }
  return {
    list, save,
    remove(id: string) {
      const data = read()
      if (!data.custom.some(template => template.id === id)) return
      data.custom = data.custom.filter(template => template.id !== id)
      data.order = data.order.filter(value => value !== id)
      write(data)
    },
    move(id: string, direction: -1 | 1) {
      const data = read()
      const order = list().map(template => template.id)
      const from = order.indexOf(id), to = from + direction
      if (from < 0 || to < 0 || to >= order.length) return
      ;[order[from], order[to]] = [order[to], order[from]]
      write({ ...data, order })
    },
    import(text: string) {
      if (text.length > 128_000) throw new Error('Summary template is too large')
      const data = JSON.parse(text)
      if (data.version !== 1) throw new Error('Unsupported summary template version')
      return save(data.template)
    },
    export(id: string) {
      const template = list().find(item => item.id === id)
      if (!template) throw new Error('Summary template not found')
      return JSON.stringify({ version: 1, template: templateFields(template) }, null, 2) + '\n'
    },
  }
}
