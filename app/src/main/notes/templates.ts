import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SummaryTemplate, TemplateChoice, TemplateFields, TemplateTitleRule, TemplateChoiceReason } from '../../shared/summaryTemplates'
import { firstMatchingRule } from '../../shared/titleRules'

const starters = ['general', 'tracking', 'client-consulting', 'custdev', 'team-sync', 'one-on-one', 'hiring', 'lecture', 'mastermind', 'long-meeting', 'multi-session']
const LONG_MEETING_MS = 90 * 60_000

/** The order old versions used: templates in list order, each template's rules in their order. */
export function deriveTitleRules(list: SummaryTemplate[]): TemplateTitleRule[] {
  return list.flatMap(template => template.rules.map(({ kind, pattern }, index) => ({ id: `${template.id}:${index}`, kind, pattern, templateId: template.id })))
}

export function resolveTemplateChoice(list: SummaryTemplate[], title: string, selection?: string | null, durationMs = 0, rules?: readonly TemplateTitleRule[]): { template: SummaryTemplate; reason: TemplateChoiceReason; rule?: TemplateTitleRule } {
  const general = list.find(template => template.id === 'general') ?? list[0]
  if (selection != null) {
    const chosen = list.find(template => template.id === selection)
    return chosen ? { template: chosen, reason: 'manual' } : { template: general, reason: 'default' }
  }
  const ordered = (rules ?? deriveTitleRules(list)).filter(rule => list.some(template => template.id === rule.templateId))
  const match = firstMatchingRule(ordered, title)
  if (match) return { template: list.find(template => template.id === match.templateId)!, reason: 'rule', rule: match }
  if (durationMs >= LONG_MEETING_MS) {
    const long = list.find(template => template.id === 'long-meeting')
    if (long) return { template: long, reason: 'duration' }
  }
  return { template: general, reason: 'default' }
}

export function resolveTemplate(list: SummaryTemplate[], title: string, selection?: string | null, durationMs = 0, rules?: readonly TemplateTitleRule[]) {
  return resolveTemplateChoice(list, title, selection, durationMs, rules).template
}

/** What Settings' title checker shows for an Automatic choice. */
export function checkTemplateTitle(list: SummaryTemplate[], title: string, durationMs: number, rules?: readonly TemplateTitleRule[]): TemplateChoice {
  const { template, reason, rule } = resolveTemplateChoice(list, title, undefined, durationMs, rules)
  return { templateId: template.id, title: template.title, reason, ...(rule ? { rule: { kind: rule.kind, pattern: rule.pattern } } : {}) }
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
  const description = input.description === '' ? undefined : input.description
  if (!Array.isArray(rules) || rules.length > 50 || !Array.isArray(participants) || participants.length > 100) return fail()
  if (peopleCount !== undefined && (!Number.isInteger(peopleCount) || peopleCount < 1 || peopleCount > 100)) return fail()
  if ([multiSession, recap, upperBound].some(value => typeof value !== 'boolean')) return fail()
  return {
    title: text(input.title, 120), prompt: text(input.prompt, 12_000),
    ...(description === undefined ? {} : { description: text(description, 500) }),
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
  const read = (): { custom: SummaryTemplate[]; order: string[]; overrides: Record<string, TemplateFields>; titleRules?: TemplateTitleRule[] } => existsSync(file)
    ? { overrides: {}, ...JSON.parse(readFileSync(file, 'utf8')) } : { custom: [], order: [], overrides: {} }
  const write = (data: ReturnType<typeof read>) => {
    mkdirSync(dir, { recursive: true })
    writeFileSync(`${file}.tmp`, JSON.stringify(data, null, 2), { mode: 0o600 })
    renameSync(`${file}.tmp`, file)
  }
  const list = () => {
    const { custom, order, overrides } = read()
    const language = locale() === 'ru' ? 'ru' : 'en'
    let originals = builtin.get(language)
    if (!originals) {
      originals = starters.map(id => starter(bundled, id, language))
      builtin.set(language, originals)
    }
    const all = new Map([...custom, ...originals].map(template => [template.id, template]))
    // An override owns every editable field, including intentionally cleared optional fields.
    for (const original of originals) {
      const fields = overrides[original.id]
      if (fields) all.set(original.id, { ...fields, id: original.id, builtin: true, customized: true })
    }
    return [...new Set([...order, ...all.keys()])].flatMap(id => all.get(id) ?? [])
  }
  const titleRules = () => {
    const data = read()
    return Array.isArray(data.titleRules) ? data.titleRules : deriveTitleRules(list())
  }
  const save = (raw: unknown, id?: string) => {
    const data = read()
    const fields = templateFields(raw)
    if (id !== undefined && starters.includes(id)) {
      data.overrides[id] = fields
      write(data)
      return { ...fields, id, builtin: true, customized: true }
    }
    const index = data.custom.findIndex(template => template.id === id)
    if (id !== undefined && index < 0) throw new Error('Summary template not found')
    const saved = { ...fields, id: id ?? randomUUID() }
    if (index < 0) {
      data.custom.unshift(saved)
      data.order.unshift(saved.id)
    } else data.custom[index] = saved
    write(data)
    return saved
  }
  const saveTitleRules = (raw: unknown): boolean => {
    if (!Array.isArray(raw) || raw.length > 200) return false
    const templates = new Set(list().map(template => template.id))
    const rules: TemplateTitleRule[] = []
    for (const item of raw) {
      if (!item || typeof item !== 'object') return false
      const { id, kind, pattern, templateId } = item as Partial<TemplateTitleRule>
      if ((kind !== 'contains' && kind !== 'glob') || typeof pattern !== 'string' || !pattern.trim() || pattern.trim().length > 200) return false
      if (typeof templateId !== 'string' || !templates.has(templateId)) return false
      rules.push({ id: typeof id === 'string' && id && !id.startsWith('new-') ? id : randomUUID(), kind, pattern: pattern.trim(), templateId })
    }
    write({ ...read(), titleRules: rules })
    return true
  }
  // Old files only had per-template rules: copy them into the ordered shared list once, without changing their meaning.
  if (existsSync(file)) {
    const data = read()
    if (data.titleRules === undefined) write({ ...data, titleRules: deriveTitleRules(list()) })
  }
  return {
    list, save, titleRules, saveTitleRules,
    checkTitle(title: string, durationMs: number) { return checkTemplateTitle(list(), title, durationMs, titleRules()) },
    reset(id: string) {
      const data = read()
      if (!starters.includes(id) || !Object.hasOwn(data.overrides, id)) return
      delete data.overrides[id]
      write(data)
    },
    remove(id: string) {
      const data = read()
      if (!data.custom.some(template => template.id === id)) return
      data.custom = data.custom.filter(template => template.id !== id)
      data.order = data.order.filter(value => value !== id)
      if (Array.isArray(data.titleRules)) data.titleRules = data.titleRules.filter(rule => rule.templateId !== id)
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
