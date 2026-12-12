/**
 * The mask engine (М-1): pure, testable, no Electron and no Node built-ins. Input is one meeting's text as the
 * app builds it for copy or export; output is the same text with names, companies and contacts replaced by codes,
 * plus the findings the review screen shows. The caller in main (mask/ipc.ts) keeps the code table and builds the
 * text; the interface (settings section, dialogs, review screen, menu items) is М-2.
 *
 * The layers, from the mask_transcript v2.3 rulebook:
 *  1. the meeting's known people — calendar attendees, call speaker names, the person's own name, the people table —
 *     matched in every case, diminutive and transliteration, each to their entity in the encrypted table;
 *  2. the shipped name dictionaries (RU/EN; other languages by file) — every name they know is masked;
 *  3. brands and the person's own keep-words are never hidden;
 *  4. manual marks;
 *  5. shape rules for all languages: emails, phones, links, @-handles, long numbers, dates that carry a year, sums
 *     (off by default), and for Russian also surnames, cities, universities, employers and legal entities.
 * What stays questionable after that is never replaced on its own (check.ts): it becomes a question for the review
 * screen, and while such questions are open, copy and export are refused. In "cut" mode the line is cut instead.
 *
 * The engine asks a resolver for the entity behind a finding: same person, same code, across all meetings. Two
 * different people whose names are written the same share that one code — that is what comparing by normalized
 * form means; a shared email never merges two different names.
 */
import { atSentenceStart, checkLine, type CheckHit } from './check'
import { categoryOfKind, codeOf, hiddenLine, type EntityKind, type ResolvedEntity } from './codes'
import { Brands, defaultBrands, dictionaryOf, type NameDictionary } from './dictionaries'
import { firstDecl, isLatin, lastDecl, norm, patrDecl, translitVariants } from './patterns'
import * as R from './rules'

export type MaskCategory = 'people' | 'company' | 'place' | 'contact' | 'amount' | 'other'
export type MaskSource = 'calendar' | 'speaker' | 'myName' | 'people' | 'dictionary' | 'pattern' | 'manual' | 'possible'

/** one thing that was found: what it is stays in main; only one meeting's review screen ever shows it */
export type Finding = {
  id: string
  category: MaskCategory
  kind: EntityKind
  value: string
  code: string
  source: MaskSource
  count: number
  doubtful: boolean
  highlightOnly: boolean
  /** which auto-check flagged it, when it is one */
  check?: 'near-code' | 'latin' | 'surname' | 'toponym' | 'possible'
  /** what the person decided, when they have */
  decision?: 'hide' | 'keep' | 'brand'
}

/** a transcript line: who the call app said was talking, and what they said */
export type MaskLine = { speaker: string | null; text: string }

/** what the mask knows about the meeting before reading its text */
export type MeetingFacts = {
  title: string
  attendees: Array<{ name: string; email: string | null }>
  myName: string
  /** the people the person has met (the people table): names and emails */
  people: Array<{ name: string; email: string | null }>
  /** speaker labels the call app gave (null and 'me' left out) */
  speakers: string[]
}

/** the person's decisions for one meeting: which findings to hide or keep, and their manual marks */
export type MaskDecisions = { hide: string[]; keep: string[]; brand: string[]; marks: Array<{ text: string; category: MaskCategory }> }

export type MaskOptions = {
  /** the language whose rules apply: 'ru' also uses the Russian shapes, anything else the language-free ones */
  language: string
  /** the language the codes are written in: 'ru' for [Человек-1], anything else English [Person-1] */
  codeLanguage: string
  /** sums stay visible unless the person turned this off */
  showAmounts: boolean
  /** ask about doubtful lines (the default), or cut such lines whole */
  doubtful: 'ask' | 'cut'
  /** the person's own words that are never hidden */
  keepWords: string[]
}

/** how the engine asks for the entity behind a finding: same key, same code, in every meeting */
export type EntityResolver = (kind: EntityKind, key: string, value: string, aliases?: string[]) => ResolvedEntity

export type MaskCounts = { people: number; companies: number; contacts: number; places: number; amounts: number; other: number; cutLines: number; attention: number }

export type MaskPreview = { source: string; masked: string }

export type MaskResult = {
  findings: Finding[]
  counts: MaskCounts
  /** changed lines as they were and as they became: the review screen's before/after */
  preview: MaskPreview[]
}

export type MaskerInit = {
  facts: MeetingFacts
  options: MaskOptions
  resolver: EntityResolver
  decisions?: MaskDecisions
  dictionary?: NameDictionary
  brands?: Brands
}

const TOKEN = /\p{L}[\p{L}\p{M}\d']*/gu
const EMAIL_TOKEN = /^[\w.+-]+@[\w-]+\.[\w.-]+$/
const PHONE_TOKEN = /(?:\+?7|8)[\s\-()]*\d{3}[\s\-()]*\d{3}[\s\-]*\d{2}[\s\-]*\d{2}|[+]\d[\d\s\-()]{6,}/
const URL_TOKEN = /^(?:https?:\/\/|www\.)\S+$/u

/** endings a declined Russian word can carry; stripping them gives the word's base for an entity key */
const CASE_ENDINGS = ['ого', 'ому', 'ыми', 'ых', 'ами', 'ями', 'ой', 'ою', 'ей', 'ею', 'ем', 'ём', 'ую', 'ам', 'ах', 'а', 'у', 'е', 'ы', 'и', 'ю', 'я', 'о']
const stripEndings = (n: string): string => {
  for (const e of CASE_ENDINGS) if (n.length > e.length + 2 && n.endsWith(e)) return n.slice(0, -e.length)
  return n
}
/** a Russian word's base with its case ending off, keeping its own capital */
const baseOf = (word: string): string => {
  const n = norm(word)
  return word.slice(0, stripEndings(n).length) || word
}
const baseKey = (word: string): string => 'norm:' + (isLatin(word) ? norm(word) : stripEndings(norm(word)))
/** companies and other names: a trailing vowel or soft sign is case-driven, so it is not part of the identity */
const nameKey = (word: string): string => 'norm:' + norm(word).replace(/[аеиоуыэюяь]+$/, '')
/** a legal entity's name without the ООО/ИП part and the quotes */
const legalName = (match: string): string => match.replace(/^(?:ООО|ИП|АО|ПАО|ЗАО|ОАО)\s+/u, '').replace(/[«»"]/g, '').trim()

const hash = (s: string): string => {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) }
  return (h >>> 0).toString(36)
}

type KnownPerson = {
  entity: ResolvedEntity
  source: MaskSource
  display: string
  first: string[]
  last: string[]
  patr: string[]
}

/** the meeting's known people, matched word by word in any case */
class PersonForms {
  private readonly exact = new Map<string, KnownPerson[]>()
  private readonly stems = new Map<string, Array<{ person: KnownPerson; suffixes: string[] }>>()
  private readonly suffixes: string[] = []

  add(person: KnownPerson, words: string[], decl: (w: string) => { stem: string; suffixes: string[] } | null) {
    for (const word of words) {
      if (!word) continue
      const n = norm(word)
      this.exact.set(n, [...(this.exact.get(n) ?? []), person])
      if (isLatin(word)) continue
      const d = decl(word)
      if (!d || !d.suffixes.length) continue
      for (const s of d.suffixes) if (s && !this.suffixes.includes(s)) this.suffixes.push(s)
      this.stems.set(d.stem, [...(this.stems.get(d.stem) ?? []), { person, suffixes: d.suffixes }])
    }
    this.suffixes.sort((a, b) => b.length - a.length)
  }

  /** the people whose name this written word is a form of */
  match(token: string): KnownPerson[] {
    const n = norm(token)
    const direct = this.exact.get(n)
    if (direct) return direct
    for (const suffix of this.suffixes) {
      if (n.length <= suffix.length + 1 || !n.endsWith(suffix)) continue
      const hits = (this.stems.get(n.slice(0, -suffix.length)) ?? []).filter((h) => h.suffixes.includes(suffix))
      if (hits.length) return hits.map((h) => h.person)
    }
    return []
  }
}

/** spans of a line to replace, applied back-to-front, never overlapping */
type Span = { start: number; end: number; code: string }
function applySpans(text: string, spans: Span[]): string {
  const sorted = [...spans].sort((a, b) => b.start - a.start)
  let out = text
  for (const s of sorted) out = out.slice(0, s.start) + s.code + out.slice(s.end)
  return out
}

export class Masker {
  private readonly findings = new Map<string, Finding>()
  private readonly used = new Map<MaskCategory, Set<string>>()
  private readonly resolver: EntityResolver
  private readonly cache = new Map<string, ResolvedEntity>()
  private readonly codeLanguage: string
  private readonly options: MaskOptions
  private readonly dictionary?: NameDictionary
  private readonly brands: Brands
  private readonly keep: Set<string>
  private readonly decisions: MaskDecisions
  private readonly first = new PersonForms()
  private readonly last = new PersonForms()
  private readonly patr = new PersonForms()
  private readonly preview: MaskPreview[] = []
  private cutLines = 0
  private isRu: boolean

  constructor(init: MaskerInit) {
    this.options = init.options
    this.codeLanguage = init.options.codeLanguage
    this.resolver = init.resolver
    this.decisions = { hide: [], keep: [], brand: [], marks: [], ...(init.decisions ?? {}) }
    this.dictionary = init.dictionary ?? dictionaryOf(init.options.language)
    this.brands = init.brands ?? defaultBrands
    this.keep = new Set(init.options.keepWords.map(norm))
    this.isRu = init.options.language === 'ru'
    this.learnKnownPeople(init.facts)
  }

  // ---------- the two entry points

  /** a block of text (notes, summary, a whole Markdown file): masked line by line */
  text(text: string): MaskResult & { text: string } {
    const masked = text.split('\n').map((line) => this.maskOne(line, null))
    return { ...this.summary(), text: masked.join('\n') }
  }

  /** a transcript: each line masked whole, its speaker label with it; a cut line keeps its speaker */
  transcript(lines: MaskLine[]): MaskResult & { lines: MaskLine[] } {
    const out = lines.map((line) => {
      const speaker = line.speaker ? this.maskOne(line.speaker, null).trim() : null
      return { speaker: speaker || line.speaker, text: this.maskOne(line.text, line.speaker).trim() }
    })
    return { ...this.summary(), lines: out }
  }

  // ---------- the meeting's known people (layer 1)

  private learnKnownPeople(facts: MeetingFacts) {
    const seen = new Set<string>()
    const addPerson = (raw: string, email: string | null, source: MaskSource) => {
      const name = raw.replace(/\s+/g, ' ').trim()
      if (!name || name.includes('@')) return
      const key = name.toLowerCase() + (email ?? '')
      if (seen.has(key)) return
      seen.add(key)
      const words = name.split(' ')
      const firstWord = words[0]
      const lastWord = words.length >= 2 ? words.at(-1)! : ''
      const patrWord = words.length >= 3 ? words[1] : ''
      // the email is the identity when there is one; the names are aliases either way
      const entity = this.entity('person', email ? `email:${email.toLowerCase()}` : 'norm:' + norm(name), name,
        ['norm:' + norm(name), 'norm:' + norm(firstWord), ...(lastWord ? ['norm:' + norm(lastWord)] : [])])
      const person: KnownPerson = { entity, source, display: name, first: [], last: [], patr: [] }
      const forms = this.dictionary?.formsOf(firstWord)
      person.first = [firstWord, ...(forms?.dims ?? []), ...(forms?.latin ?? []), ...translitVariants(firstWord)]
      person.last = [lastWord, ...translitVariants(lastWord)]
      person.patr = [patrWord]
      this.first.add(person, person.first, firstDecl)
      this.last.add(person, person.last, lastDecl)
      if (patrWord) this.patr.add(person, [patrWord], patrDecl)
    }
    for (const a of facts.attendees) addPerson(a.name, a.email, 'calendar')
    for (const s of facts.speakers) addPerson(s, null, 'speaker')
    if (facts.myName) addPerson(facts.myName, null, 'myName')
    for (const p of facts.people) addPerson(p.name, p.email, 'people')
  }

  // ---------- one line at a time

  private maskOne(line: string, label: string | null): string {
    let text = line
    for (const mark of this.decisions.marks) text = this.maskMark(text, mark)
    text = this.maskContacts(text)
    // shapes first, the way the rulebook orders them: ООО «Ромашка» is a company before it is anyone's name
    text = this.maskShapes(text)
    text = this.maskNameWords(text)
    text = this.maskSums(text)
    text = this.glueNamesToCodes(text)
    text = text.replace(/(\[[^\[\]]+\])(?:\s+\1)+/gu, '$1').replace(/[ \t]{2,}/gu, ' ')
    const { text: settled, cut } = this.settleDoubtful(text)
    if (cut) return hiddenLine(this.codeLanguage)
    if (settled !== line) this.preview.push({ source: label != null ? `${label}: ${line}` : line, masked: settled })
    return settled
  }

  /** a manual mark: exactly the words the person selected, to the category they chose */
  private maskMark(text: string, mark: { text: string; category: MaskCategory }): string {
    const value = mark.text.trim()
    if (!value) return text
    const kind = kindOfCategory(mark.category, value)
    const re = new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gu')
    return text.replace(re, (match) => this.codeOfEntity(this.entityOf(kind, nameKey(value), value), 'manual', value))
  }

  private maskContacts(text: string): string {
    text = text.replace(R.EMAIL_RE, (m) => this.codeOfEntity(this.entityOf('email', m.toLowerCase(), m), 'pattern', m))
    // a link the brand list knows (the app's own site) is no secret: it stays
    text = text.replace(R.URL_RE, (m) => {
      // the link's own trailing dot is the sentence's: hide the link, leave the dot
      const link = m.replace(/\.$/u, '')
      const dot = m.length > link.length ? '.' : ''
      if (this.brands.ok(link) || this.brands.ok(link.replace(/^https?:\/\//, ''))) return m
      return this.codeOfEntity(this.entityOf('link', link.toLowerCase(), link), 'pattern', link) + dot
    })
    text = text.replace(R.HANDLE_RE, (m) => this.codeOfEntity(this.entityOf('other', m.toLowerCase(), m), 'pattern', m))
    text = text.replace(R.PHONE_RE, (m) => this.codeOfEntity(this.entityOf('phone', m.replace(/\D/g, ''), m), 'pattern', m))
    text = text.replace(R.LONGNUM_RE, (m) => this.codeOfEntity(this.entityOf('phone', m.replace(/\D/g, ''), m), 'pattern', m))
    return text.replace(R.DIGITWORDS_RE, (m) => this.codeOfEntity(this.entityOf('phone', norm(m).replace(/\s/g, ''), m), 'pattern', m))
  }

  /** the name layers: known people first (full name when there is one), then the dictionary, then surname shapes */
  private maskNameWords(text: string): string {
    const tokens = [...text.matchAll(TOKEN)].map((m) => ({ word: m[0], start: m.index!, end: m.index! + m[0].length }))
    const spans: Span[] = []
    let covered = -1
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i]
      if (t.start < covered) continue
      const persons = this.first.match(t.word)
      if (persons.length) {
        const person = persons[0]
        // full name: First (Patronymic) Last
        const isPersonAt = (k: number, forms: PersonForms) => !!tokens[k] && forms.match(tokens[k].word).includes(person)
        let end = t.end
        if (isPersonAt(i + 1, this.last)) end = tokens[i + 1]!.end
        else if (isPersonAt(i + 1, this.patr) && isPersonAt(i + 2, this.last)) end = tokens[i + 2]!.end
        covered = end
        spans.push({ start: t.start, end, code: this.codeOfEntity(person.entity, person.source, person.display) })
        continue
      }
      const lasts = this.last.match(t.word)
      if (lasts.length) {
        const person = lasts[0]
        // Last then First: Петрова Анна
        const nextIsFirst = !!tokens[i + 1] && this.first.match(tokens[i + 1].word).includes(person)
        const end = nextIsFirst ? tokens[i + 1]!.end : t.end
        covered = end
        spans.push({ start: t.start, end, code: this.codeOfEntity(person.entity, person.source, person.display) })
        continue
      }
      const patrs = this.patr.match(t.word)
      if (patrs.length) {
        spans.push({ start: t.start, end: t.end, code: this.codeOfEntity(patrs[0].entity, patrs[0].source, patrs[0].display) })
        continue
      }
      if (this.whitelisted(t.word)) continue
      if (this.dictionary) {
        const head = this.dictionary.wordHeadword(t.word)
        if (head) {
          spans.push({ start: t.start, end: t.end, code: this.codeOfEntity(this.entityOf('person', 'norm:' + norm(head), head), 'dictionary', head) })
          continue
        }
      }
      // a Russian surname by its ending, mid-sentence; a sentence-initial one becomes a question instead
      if (this.isRu && R.SURNAME_SHAPE.test(t.word) && (midSentence(text, t.start) || besideCode(text, t.start, t.end))) {
        const base = baseOf(t.word)
        spans.push({ start: t.start, end: t.end, code: this.codeOfEntity(this.entityOf('person', baseKey(base), base), 'pattern', base) })
      }
    }
    return applySpans(text, spans)
  }

  /** the shape rules that need more than one word to be seen */
  private maskShapes(text: string): string {
    // dates that carry a year (birth dates read like this) are hidden in every language
    for (const re of R.DATE_RES) text = text.replace(re, (m) => this.whitelisted(m) ? m : this.codeOfEntity(this.entityOf('other', 'date:' + norm(m).replace(/\s/g, ''), m), 'pattern', m))
    if (!this.isRu) return text
    const whole: Array<[RegExp, EntityKind]> = [
      [R.CITY_RE, 'place'], [R.VUZ_RE, 'place'], [R.EMPLOYER_RE, 'company'], [R.STREET_RE, 'place'], [R.HOUSE_RE, 'place'], [R.LEGAL_RE, 'company'],
    ]
    for (const [re, kind] of whole) text = text.replace(re, (match) => {
      const value = kind === 'company' && re === R.LEGAL_RE ? legalName(match) : match
      return this.whitelisted(value) ? match : this.codeOfEntity(this.entityOf(kind, nameKey(value), value), 'pattern', value)
    })
    // "I work at X" / "studied at X" / "the company X": the capitalized X is the thing itself
    const contexted: Array<[RegExp, EntityKind]> = [[R.WORKPLACE_RE, 'company'], [R.STUDY_RE, 'place'], [R.ORGWORD_RE, 'company']]
    for (const [re, kind] of contexted) text = text.replace(re, (match, caps: string) => {
      if (this.whitelisted(caps)) return match
      return this.codeOfEntity(this.entityOf(kind, nameKey(caps), caps), 'pattern', caps)
    })
    // a toponym by shape, mid-sentence
    for (const re of [R.TOPO_RE, R.EXTRA_SURN_RE]) text = text.replace(re, (match, word: string) => {
      if (this.whitelisted(word)) return match
      const kind = re === R.TOPO_RE ? 'place' : 'person'
      const base = baseOf(word)
      return this.codeOfEntity(this.entityOf(kind, baseKey(base), base), 'pattern', base)
    })
    // a quoted name is a company or project: «Ромашка», unless the brand list knows it
    text = text.replace(R.QUOTE_RE, (match) => {
      const inner = match.slice(1, -1)
      return this.whitelisted(inner) ? match : this.codeOfEntity(this.entityOf('company', nameKey(inner), inner), 'pattern', inner)
    })
    return text
  }

  private maskSums(text: string): string {
    if (this.options.showAmounts) return text
    for (const re of R.SUM_RES) text = text.replace(re, (m) => this.codeOfEntity(this.entityOf('amount', 'num:' + m.replace(/[^\dкkКK.,]/g, '').replace(/\s/g, ''), m), 'pattern', m))
    return text.replace(R.SUM_CUE_RE, (match, captured: string) => {
      if (typeof captured !== 'string' || !captured.length) return match
      const at = match.lastIndexOf(captured)
      return match.slice(0, at) + this.codeOfEntity(this.entityOf('amount', 'num:' + captured.replace(/\s/g, ''), captured), 'pattern', captured)
    })
  }

  /** a name-like word or a title next to a code belongs to it: [Человек-1] Сашка → [Человек-1] */
  private glueNamesToCodes(text: string): string {
    const code = '(\\[[^\\[\\]]+\\])'
    if (this.dictionary) {
      text = text.replace(new RegExp(code + '\\s+(\\p{Lu}\\p{L}+)', 'gu'), (m, c: string, word: string) => (this.dictionary!.isNameWord(word) ? c : m))
      text = text.replace(new RegExp('(\\p{Lu}\\p{L}+)\\s+' + code, 'gu'), (m, word: string, c: string) => (this.dictionary!.isNameWord(word) ? c : m))
    }
    // a job title next to a code belongs to that person: директор [Человек-1] → [Человек-1]
    text = text.replace(new RegExp(`(?:${R.TITLE_RE.source})\\s+${code}`, 'gu'), (_m, c: string) => c)
    text = text.replace(new RegExp(`${code}\\s+(?:${R.TITLE_RE.source})`, 'gu'), (_m, c: string) => c)
    return text
  }

  // ---------- the questions (check.ts)

  /** what check.ts still finds: questions in "ask" mode (the copy is then refused), cut lines in "cut" mode */
  private settleDoubtful(text: string): { text: string; cut: boolean } {
    const hits = checkLine(text, { dictionary: this.dictionary, brands: this.brands, keep: (w) => this.whitelisted(w) })
    if (!hits.length) return { text, cut: false }
    if (this.options.doubtful === 'cut') { this.cutLines++; return { text, cut: true } }
    const spans: Span[] = []
    for (const h of hits) {
      const id = 'd:' + hash(h.check + '|' + norm(h.value))
      const decided = this.decisionOf(id)
      if (decided === 'keep' || decided === 'brand') { this.recordDecided(id, h, decided); continue }
      if (decided === 'hide') {
        spans.push({ start: h.start, end: h.end, code: this.codeOfEntity(this.entityOf(h.kind, baseKey(h.value), baseOf(h.value)), sourceOfCheck(h), h.value) })
        this.recordDecided(id, h, 'hide')
        continue
      }
      this.addFinding({
        id, category: categoryOfKind(h.kind), kind: h.kind, value: h.value, code: '', source: sourceOfCheck(h),
        count: 1, doubtful: true, highlightOnly: true, check: h.check,
      })
    }
    if (spans.length) return { text: applySpans(text, spans), cut: false }
    return { text, cut: false }
  }

  private decisionOf(id: string): 'hide' | 'keep' | 'brand' | undefined {
    if (this.decisions.hide.includes(id)) return 'hide'
    if (this.decisions.keep.includes(id)) return 'keep'
    if (this.decisions.brand.includes(id)) return 'brand'
    return undefined
  }

  private recordDecided(id: string, h: CheckHit, decision: 'hide' | 'keep' | 'brand') {
    this.addFinding({
      id, category: categoryOfKind(h.kind), kind: h.kind, value: h.value, code: codeOf(h.kind, 0, this.codeLanguage),
      source: sourceOfCheck(h), count: 1, doubtful: false, highlightOnly: decision !== 'hide', check: h.check, decision,
    })
  }

  // ---------- entities, codes and findings

  private entity(kind: EntityKind, key: string, value: string, aliases?: string[]): ResolvedEntity {
    const cacheKey = kind + '|' + key
    const hit = this.cache.get(cacheKey)
    if (hit) return hit
    const resolved = this.resolver(kind, key, value, aliases)
    this.cache.set(cacheKey, resolved)
    return resolved
  }

  private entityOf(kind: EntityKind, key: string, value: string, aliases?: string[]): ResolvedEntity {
    return this.entity(kind, key, value, aliases)
  }

  private codeOfEntity(entity: ResolvedEntity, source: MaskSource, value: string): string {
    const category = categoryOfKind(entity.kind)
    this.used.set(category, new Set([...(this.used.get(category) ?? []), entity.id]))
    this.addFinding({ id: 'e:' + entity.id, category, kind: entity.kind, value, code: codeOf(entity.kind, entity.number, this.codeLanguage), source, count: 1, doubtful: false, highlightOnly: false })
    return codeOf(entity.kind, entity.number, this.codeLanguage)
  }

  private addFinding(f: Finding) {
    const existing = this.findings.get(f.id)
    if (existing) { existing.count++; if (f.value && !existing.value) existing.value = f.value; return }
    this.findings.set(f.id, f)
  }

  private whitelisted(value: string): boolean {
    const words = value.split(/[\s«»"'.]+/).filter(Boolean)
    return words.length > 0 && words.every((w) => this.keep.has(norm(w)) || this.brands.ok(w))
  }

  // ---------- what came out

  private summary(): MaskResult {
    const findings = [...this.findings.values()]
    const sizes: Record<MaskCategory, keyof MaskCounts> = { people: 'people', company: 'companies', place: 'places', contact: 'contacts', amount: 'amounts', other: 'other' }
    const counts = { people: 0, companies: 0, contacts: 0, places: 0, amounts: 0, other: 0 } as MaskCounts
    for (const [category, entities] of this.used) counts[sizes[category]] = entities.size
    counts.cutLines = this.cutLines
    counts.attention = this.options.doubtful === 'cut' ? 0 : findings.filter((f) => f.doubtful && !f.decision).length
    return { findings, counts, preview: this.preview }
  }
}

const sourceOfCheck = (h: CheckHit): MaskSource => (h.check === 'possible' ? 'possible' : 'pattern')
const midSentence = (text: string, at: number): boolean => !atSentenceStart(text, at)
const besideCode = (text: string, start: number, end: number): boolean => /\]\s*$/.test(text.slice(0, start)) || /^\s*\[/.test(text.slice(end))

/** a category the person picked for a manual mark, with the contact kind read off the words themselves */
export function kindOfCategory(category: MaskCategory, value: string): EntityKind {
  if (category !== 'contact') return category === 'people' ? 'person' : category === 'company' ? 'company' : category === 'place' ? 'place' : category === 'amount' ? 'amount' : 'other'
  if (EMAIL_TOKEN.test(value)) return 'email'
  if (PHONE_TOKEN.test(value.trim())) return 'phone'
  if (URL_TOKEN.test(value)) return 'link'
  return 'other'
}

/** one block of text */
export function maskText(text: string, init: MaskerInit): MaskResult & { text: string } {
  return new Masker(init).text(text)
}

/** one transcript */
export function maskTranscript(lines: MaskLine[], init: MaskerInit): MaskResult & { lines: MaskLine[] } {
  return new Masker(init).transcript(lines)
}
