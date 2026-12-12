/**
 * Word shapes and letter forms for the mask engine, ported from the mask_transcript v2.3 rulebook (a clean copy kept
 * at ~/molva-kilo-logs/mask-ref/): Russian name declensions, diminutive derivation, transliteration both ways and the
 * one-letter-off comparison. Pure functions, no Electron, no Node built-ins, so tests and any process can use them.
 */

export const norm = (s: string): string => s.toLowerCase().replace(/ё/g, 'е')

export const isLatin = (w: string): boolean => /^[A-Za-z0-9' .-]+$/.test(w)

/** how a name's word is written: its stem plus the endings it takes in Russian cases */
export type Declension = { stem: string; suffixes: string[] }

/** Names that are also ordinary words: their short forms stay words, so no blank suffix (Над-ежда stays no match). */
const HOMONYM_BASES = new Set(['над', 'том', 'лен', 'рай', 'лис', 'сон', 'лен', 'ден', 'мил', 'вер', 'нин', 'тон', 'ген', 'коль', 'лев', 'ас', 'дан'])

/** A first name's cases: the stem and the endings after it (a blank one is the name as given). */
export function firstDecl(word: string): Declension | null {
  const w = word.toLowerCase()
  if (isLatin(w)) return { stem: w, suffixes: [] }
  if (HOMONYM_BASES.has(w.slice(0, -1)) && /[яа]$/.test(w)) {
    return w.endsWith('я')
      ? { stem: w.slice(0, -1), suffixes: ['я', 'и', 'е', 'ю', 'ей', 'ею', 'ёй'] }
      : { stem: w.slice(0, -1), suffixes: ['а', 'ы', 'и', 'е', 'у', 'ой', 'ою', 'ей'] }
  }
  if (w.endsWith('ья')) return { stem: w.slice(0, -2), suffixes: ['ь', 'ья', 'ьи', 'ье', 'ью', 'ьёй', 'ьей'] }
  if (w.endsWith('ия')) return { stem: w.slice(0, -1), suffixes: ['', 'я', 'и', 'ю', 'ей', 'ею'] }
  if (w.endsWith('я')) return { stem: w.slice(0, -1), suffixes: ['', 'я', 'и', 'е', 'ю', 'ей', 'ею', 'ёй', 'ь'] }
  if (w.endsWith('а')) return { stem: w.slice(0, -1), suffixes: ['', 'а', 'ы', 'и', 'е', 'у', 'ой', 'ою', 'ей'] }
  if (/[йь]$/.test(w)) return { stem: w.slice(0, -1), suffixes: ['й', 'ь', 'я', 'ю', 'ем', 'ём', 'е'] }
  return { stem: w, suffixes: ['', 'а', 'у', 'ом', 'е', 'ем'] }
}

/** A surname's cases; null for a latin one, which never declines. */
export function lastDecl(word: string): Declension | null {
  const w = word.toLowerCase()
  if (isLatin(w)) return { stem: w, suffixes: [] }
  if (/(ский|цкий)$/.test(w)) return { stem: w.slice(0, -2), suffixes: ['ий', 'ого', 'ому', 'им', 'ом'] }
  if (/(ская|цкая)$/.test(w)) return { stem: w.slice(0, -2), suffixes: ['ая', 'ой', 'ую'] }
  if (/(енко|ко|ых|их|о|ок)$/.test(w)) return { stem: w, suffixes: [''] }
  if (/[ая]$/.test(w)) return { stem: w.slice(0, -1), suffixes: ['а', 'я', 'ой', 'ей', 'у', 'ю', 'ы', 'и', 'е'] }
  return { stem: w, suffixes: ['', 'а', 'у', 'ом', 'ым', 'е', 'ы'] }
}

/** A patronymic's cases (Ивановна, Иванович). */
export function patrDecl(word: string): Declension | null {
  const w = word.toLowerCase()
  if (isLatin(w)) return { stem: w, suffixes: [] }
  if (w.endsWith('на')) return { stem: w.slice(0, -1), suffixes: ['а', 'ы', 'е', 'у', 'ой', 'ою'] }
  return { stem: w, suffixes: ['', 'а', 'у', 'ем', 'ём', 'е'] }
}

/** one letter inserted, deleted or swapped: two words are close enough for a brand check */
export function lev1(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false
  if (a === b) return true
  let i = 0, j = 0, diff = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue }
    diff++
    if (diff > 1) return false
    if (a.length === b.length) { i++; j++ }
    else if (a.length > b.length) i++
    else j++  }
  diff += (a.length - i) + (b.length - j)
  return diff <= 1
}

/** a word's identity for brand matching: letters and digits only, so Zoom. zoom and ZOOM are one word */
export const brandKey = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

/** Conversational derivatives of a diminutive: Саша -> Сашка, Сашенька; Макс -> Максик. */
const DIM_BAD = new Set(['Деня', 'День'])
export function derivedForms(d: string): string[] {
  const out: string[] = []
  if (d.length < 4) return out
  const vowel = /[аеёиоуыэюя]/
  if (d.endsWith('а') && !vowel.test(d[d.length - 2])) out.push(d.slice(0, -1) + 'ка', d.slice(0, -1) + 'енька')
  else if (d.endsWith('я') && !vowel.test(d[d.length - 2])) out.push(d.slice(0, -1) + 'ька', d.slice(0, -1) + 'енька', d.slice(0, -1) + 'юша')
  else if (!vowel.test(d[d.length - 1]) && !/[ьй]$/.test(d)) out.push(d + 'ик')
  return out.filter((x) => !DIM_BAD.has(x))
}

/** every way a word's first name is said: the name itself, its diminutives and what those derive into */
export function diminutivesOf(first: string, known: string[]): string[] {
  const all = new Set<string>(known)
  for (const d of known) for (const f of derivedForms(d)) all.add(f)
  all.delete(first)
  return [...all].filter((x) => norm(x) !== norm(first))
}

// transliteration: the usual table and the spellings people and ASR write instead
const C2L: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n',
  о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ы: 'y', ь: '',
  э: 'e', ю: 'yu', я: 'ya',
}
const C2L_ALT: Record<string, string[]> = { й: ['i', 'j'], х: ['h'], ц: ['c', 'tz'], ю: ['iu', 'u'], я: ['ia', 'a'], ё: ['yo', 'e'], ж: ['j'], щ: ['sch'], ы: ['i'], и: ['y'], к: ['c'] }

/** A Cyrillic word in Latin letters: the usual rendering and a few typical ones (passport, ASR, spoken). */
export function translitVariants(word: string, limit = 10): string[] {
  const w = word.toLowerCase()
  if (isLatin(w) || !/[а-яё]/.test(w)) return []
  const conv = (s: string, altAt = -1, alt = '', style = 0): string => {
    const out: string[] = []
    for (let i = 0; i < s.length; i++) {
      if (i === altAt) { out.push(alt); continue }
      let r = C2L[s[i]] ?? s[i]
      if (style === 1) r = ({ й: 'i', ю: 'iu', я: 'ia', х: 'kh', ц: 'ts', ы: 'y', ё: 'e', е: 'e' } as Record<string, string>)[s[i]] ?? r
      if (s[i] === 'е' && (i === 0 || 'аеёиоуыэюяьъ '.includes(s[i - 1]))) r = style === 2 ? 'ye' : 'e'
      out.push(r)
    }
    return out.join('').replace(/iy /g, 'y ')
  }
  const forms = [conv(w)]
  for (let i = 0; i < w.length; i++) for (const alt of C2L_ALT[w[i]] ?? []) forms.push(conv(w, i, alt))
  forms.push(conv(w, -1, '', 1), conv(w, -1, '', 2))
  if (w.endsWith('ий')) forms.push(conv(w).slice(0, -2) + 'y', conv(w).slice(0, -2) + 'i')
  if (w.endsWith('ей')) forms.push(conv(w).slice(0, -2) + 'ei')
  if (w.endsWith('ия')) forms.push(conv(w).slice(0, -2) + 'ia')
  const seen = new Set<string>(), res: string[] = []
  for (const f of forms) {
    const v = f.trim()
    if (v && v.length >= 3 && !seen.has(v)) { seen.add(v); res.push(v[0].toUpperCase() + v.slice(1)) }
  }
  return res.slice(0, limit)
}

/** A Latin word as ASR might have written it in Cyrillic. */
export function lat2cyr(word: string): string[] {
  const w = word.toLowerCase()
  if (!isLatin(w)) return []
  const di: Array<[string, string]> = [['shch', 'щ'], ['sch', 'щ'], ['sh', 'ш'], ['ch', 'ч'], ['zh', 'ж'], ['kh', 'х'], ['ts', 'ц'], ['yu', 'ю'], ['ya', 'я'], ['yo', 'ё'], ['ye', 'е'], ['ee', 'и'], ['oo', 'у'], ['th', 'т'], ['ph', 'ф'], ['ck', 'к'], ['ou', 'ау'], ['x', 'кс']]
  const one: Record<string, string> = { a: 'а', b: 'б', c: 'к', d: 'д', e: 'е', f: 'ф', g: 'г', h: 'х', i: 'и', j: 'ж', k: 'к', l: 'л', m: 'м', n: 'н', o: 'о', p: 'п', q: 'к', r: 'р', s: 'с', t: 'т', u: 'у', v: 'в', w: 'в', x: 'кс', y: 'й', z: 'з' }
  let out = ''
  for (let i = 0; i < w.length;) {
    const hit = di.find(([a]) => w.startsWith(a, i))
    if (hit) { out += hit[1]; i += hit[0].length } else { const c = w[i]; out += /[a-z]/.test(c) ? one[c] : c; i++ }
  }
  const forms = new Set([out])
  if (out.startsWith('е')) forms.add('э' + out.slice(1))
  forms.add(out.replace(/и/g, 'ы'))
  return [...forms].filter((f) => f.length >= 3).map((f) => f[0].toUpperCase() + f.slice(1))
}

/** An informal name's shape: Тёма, Сашенька, Николка (capitalised, ends in the diminutive suffixes). */
export const DIM_HEUR = /[А-ЯЁ][а-яё]{2,}(?:ша|ньк[аиуе]|еньк\w|юш[аеуи]|ёш[аеуи]|юх[аеуи]|ечк\w|очк\w|ул[яеию])|[А-ЯЁ][а-яё]{1,}(?:ньк[аиуе]|еньк\w|юш[аеуи]|ёш[аеуи])/

/** capitalized mid-sentence words that are not names at all */
const DIM_HEUR_STOP = new Set(['Наша', 'Ваша', 'Каша', 'Чаша', 'Ваше', 'Наше'])
export const isDimHeur = (w: string): boolean => !DIM_HEUR_STOP.has(w) && new RegExp(`^(?:${DIM_HEUR.source})$`).test(w)
