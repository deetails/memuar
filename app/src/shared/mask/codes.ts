/**
 * The codes that stand in for names: [Человек-1], [Person-1], … One code is one entity in the local, encrypted table
 * (mask/mask.ts decides the numbers; main/mask/store.ts keeps them). What a code looks like depends on the language
 * it is shown in, but the table never does: it stores the kind and the number. Restoring names understands codes
 * written in any language that has labels, so an answer pasted back still resolves even in another language.
 */
import type { MaskCategory } from './mask'

export type EntityKind = 'person' | 'company' | 'place' | 'email' | 'phone' | 'link' | 'amount' | 'other'
/** what the local, encrypted table says a code is: its kind, its number, and the row it lives in */
export type ResolvedEntity = { id: string; kind: EntityKind; number: number; value: string }

/** the groups the review screen shows; several kinds make one group */
export const categoryOfKind = (kind: EntityKind): MaskCategory =>
  kind === 'person' ? 'people' : kind === 'company' ? 'company' : kind === 'place' ? 'place'
    : kind === 'email' || kind === 'phone' || kind === 'link' ? 'contact' : kind === 'amount' ? 'amount' : 'other'

/** the word in a code, per kind, in Russian and English; other languages use the English words */
const LABELS: Record<EntityKind, { ru: string; en: string }> = {
  person: { ru: 'Человек', en: 'Person' },
  company: { ru: 'Компания', en: 'Company' },
  place: { ru: 'Место', en: 'Place' },
  email: { ru: 'Email', en: 'Email' },
  phone: { ru: 'Телефон', en: 'Phone' },
  link: { ru: 'Ссылка', en: 'Link' },
  amount: { ru: 'Сумма', en: 'Amount' },
  other: { ru: 'Другое', en: 'Other' },
}

/** the word a kind's code is written with in this code language (Russian for ru, English otherwise). */
export const codeLabel = (kind: EntityKind, codeLanguage: string): string => (codeLanguage === 'ru' ? LABELS[kind].ru : LABELS[kind].en)

/** [Человек-3] / [Person-3] for an entity's kind and number. */
export const codeOf = (kind: EntityKind, number: number, codeLanguage: string): string => `[${codeLabel(kind, codeLanguage)}-${number}]`

/** every way a kind's word is written, so names come back from any language's codes */
const WORD_TO_KIND = new Map<string, EntityKind>(Object.entries(LABELS).flatMap(([k, v]) => [[v.ru, k as EntityKind], [v.en, k as EntityKind]] as Array<[string, EntityKind]>))

/** a code in any language, captured as its kind word and number */
const CODE_WORD = [...WORD_TO_KIND.keys()].sort((a, b) => b.length - a.length).join('|')
export const CODE_RE = new RegExp(`\\[(?:${CODE_WORD})-\\d{1,6}\\]`, 'g')

/** what a code in the text is, or null when the bracket is something else */
export function parseCode(token: string): { kind: EntityKind; number: number } | null {
  const m = /^\[([^\-\]]+)-(\d{1,6})\]$/.exec(token)
  if (!m) return null
  const kind = WORD_TO_KIND.get(m[1])
  return kind ? { kind, number: Number(m[2]) } : null
}

/** [реплика скрыта] / [line hidden]: a line that was cut whole (check.ts) */
export const hiddenLine = (codeLanguage: string): string => (codeLanguage === 'ru' ? '[реплика скрыта]' : '[line hidden]')
