/**
 * The after-mask checks from the mask_transcript v2.3 rulebook: the auto-checks that turn what is left in the
 * masked text into questions for the review screen — a name-like word still next to a code, an unknown Latin word,
 * a surname or toponym by its shape, and (the general layer) a capitalized word mid-sentence that no dictionary
 * knows. These are findings, never automatic replacements: the person hides or keeps each one. In "cut" mode the
 * line they are in is cut whole (mask.ts), so nothing questionable is passed on.
 */
import { isLatin, norm } from './patterns'
import { EXTRA_SURN_RE, SURNAME_RE, TOPO_RE } from './rules'
import { categoryOfKind, type EntityKind } from './codes'
import type { Brands, NameDictionary } from './dictionaries'

export type CheckKind = 'near-code' | 'latin' | 'surname' | 'toponym' | 'possible'

export type CheckHit = { check: CheckKind; value: string; start: number; end: number; kind: EntityKind }

/** a word shaped like a name in any language that has case: one capital, then lowercase letters */
const NAME_SHAPED = /^\p{Lu}\p{Ll}{2,}$/u
const TOKEN = /\p{L}[\p{L}\p{M}\d']*/gu
const CODE_SPAN = /\[[^\[\]]*\]/g

/** a word stands after a sentence's end (or a bullet, or the start of the line), so its capital means nothing */
export const atSentenceStart = (line: string, at: number): boolean => {
  // on the blanked text (codes are spaces): a word starts a sentence when nothing but spaces sits between it
  // and the line's start, a sentence terminator (a dot after a code's blank ends the sentence) or a list or
  // heading marker ('- ', '## '), because those start their own sentence too
  const before = line.slice(0, at)
  const last = Math.max(before.lastIndexOf('.'), before.lastIndexOf('!'), before.lastIndexOf('?'), before.lastIndexOf('…'), before.lastIndexOf(':'), before.lastIndexOf(';'), before.lastIndexOf('#'), before.lastIndexOf('\n'))
  const since = before.slice(last + 1).trim()
  return !since || /^[-*•>]*(\[[^\[\]]*\])?[-*•>]*$/.test(since)
}

/** which kind of thing each check suggests hiding a word as */
const KIND_OF: Record<CheckKind, EntityKind> = { 'near-code': 'person', latin: 'company', surname: 'person', toponym: 'place', possible: 'person' }
export const suggestedKind = (check: CheckKind): EntityKind => KIND_OF[check]

/**
 * What is still questionable in one line of masked text. Brands, the person's own keep-words and words inside codes
 * never count; multi-word Latin names are checked as a phrase, the way the rulebook's brand list does.
 */
export function checkLine(text: string, d: { dictionary?: NameDictionary; brands: Brands; keep: (word: string) => boolean }): CheckHit[] {
  const hits: CheckHit[] = []
  const brackets = [...text.matchAll(CODE_SPAN)].map((m) => [m.index!, m.index! + m[0].length] as const)
  const inBracket = (at: number, end: number) => brackets.some(([a, b]) => at < b && a < end)
  // brackets read as blanks of the same length, so shape rules still line up with the real positions
  const plain = text.replace(CODE_SPAN, (code) => ' '.repeat(code.length))
  const shaped = (m: RegExpExecArray): boolean => !inBracket(m.index!, m.index! + m[0].length) && !atSentenceStart(plain, m.index!) && !whitelisted(m[1], d)
  for (const m of plain.matchAll(SURNAME_RE)) if (shaped(m)) hits.push(hit('surname', m[1], m.index!, m.index! + m[0].length))
  for (const m of plain.matchAll(EXTRA_SURN_RE)) if (shaped(m)) hits.push(hit('surname', m[1], m.index!, m.index! + m[0].length))
  for (const m of plain.matchAll(TOPO_RE)) if (shaped(m)) hits.push(hit('toponym', m[1], m.index!, m.index! + m[0].length))

  const tokens = [...plain.matchAll(TOKEN)].map((m) => ({ word: m[0], start: m.index!, end: m.index! + m[0].length })).filter((t) => t.word.length > 0)
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]
    if (t.word.length < 3 || !/^\p{Lu}/u.test(t.word)) continue
    if (atSentenceStart(plain, t.start)) {
      // a word right after a code is not a sentence's start: the code took the words before it
      const around = text.slice(Math.max(0, t.start - 60), t.start)
      if (!/\]\s*$/.test(around)) continue
    }
    if (whitelisted(t.word, d)) continue
    // a name-shaped word right beside a code belongs to that entity: the glue rule left it, so ask
    const before = text.slice(Math.max(0, t.start - 40), t.start)
    const after = text.slice(t.end, t.end + 40)
    if ((/\]\s*$/.test(before) || /^\s*\[/.test(after)) && d.dictionary?.isNameWord(t.word)) {
      hits.push(hit('near-code', t.word, t.start, t.end))
      continue
    }
    if (isLatin(t.word)) {
      // two- and three-word names are checked whole: New Balance is a phrase, not two unknown words
      const phrase = [t]
      while (phrase.length < 3) {
        const next = tokens[i + phrase.length]
        // a sentence's end between the words breaks the phrase (its dot sits in the gap)
        if (!next || next.start - phrase.at(-1)!.end > 2 || !isLatin(next.word) || !/^\p{Lu}/u.test(next.word)) break
        const gap = plain.slice(phrase.at(-1)!.end, next.start)
        if (/[.!?…:;]/.test(gap)) break
        phrase.push(next)
      }
      const joined = phrase.map((x) => x.word).join('')
      if (d.brands.ok(joined) || d.brands.ok(t.word)) continue
      const end = phrase.at(-1)!.end
      hits.push(hit('latin', text.slice(t.start, end), t.start, end))
      i += phrase.length - 1
      continue
    }
    if (!NAME_SHAPED.test(t.word)) continue
    hits.push(hit('possible', t.word, t.start, t.end))
  }
  return hits
}

const whitelisted = (word: string, d: { brands: Brands; keep: (word: string) => boolean }): boolean =>
  d.brands.ok(word) || d.keep(word)

const hit = (check: CheckKind, value: string, start: number, end: number): CheckHit =>
  ({ check, value, start, end, kind: suggestedKind(check) })

export const checkCategory = (check: CheckKind) => categoryOfKind(suggestedKind(check))
export const checkKey = (check: CheckKind, value: string) => `norm:${norm(value)}:${check}`
