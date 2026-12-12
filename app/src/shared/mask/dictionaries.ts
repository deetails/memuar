/**
 * The name dictionaries, one file per language in ./dictionaries/, picked up by file pattern so a language is added
 * by dropping in names.<id>.json without touching code (import.meta.glob, which the bundler resolves at build time).
 * Each file is { language, names: { headword: [diminutives] }, latin: { headword: [latin spellings] } }.
 * The compiled dictionary matches one word as written: exact nominatives, Russian case endings, diminutives,
 * Latin spellings and transliterations, back to the headword the entity is known by.
 */
import { derivedForms, firstDecl, isDimHeur, isLatin, lat2cyr, lev1, norm, brandKey, translitVariants } from './patterns'
import notice from './dictionaries/NOTICE.md?raw'

/** the sources and licenses note for the dictionary files, for the Settings modal */
export const dictionaryNotice = (): string => notice.trim()

export type DictionaryFile = { language?: string; names?: Record<string, string[]>; latin?: Record<string, string[]> }

/** which language a dictionary file is; null for a file that does not follow the names.<id>.json pattern */
export const languageOf = (fileName: string): string | null => {
  const m = /^names\.([a-z]{2}(?:-[A-Za-z]{2})?)\.json$/.exec(fileName)
  return m ? m[1] : null
}

const files = import.meta.glob<DictionaryFile>('./dictionaries/names.*.json', { eager: true, import: 'default' })

/** the languages that have a dictionary, from the files that are here */
export const dictionaryLanguages = (): string[] =>
  registryFrom(Object.fromEntries(Object.entries(files).map(([path, data]) => [path.slice(path.lastIndexOf('/') + 1), data])))

/** the registry from a file map (testable with fixtures, the same way the glob builds the real one) */
export function registryFrom(entries: Record<string, DictionaryFile>): string[] {
  return Object.keys(entries).flatMap((name) => { const id = languageOf(name); return id && entries[name]?.names ? [id] : [] }).sort()
}

/** a Russian name's case: a stem and the endings that can follow it */
type Stem = { word: string; suffixes: string[] }

export class NameDictionary {
  readonly language: string
  private readonly file: DictionaryFile
  /** words as given (nominative and Latin, normalized) → the headwords they stand for */
  private readonly exact = new Map<string, Set<string>>()
  /** a Russian stem → the names whose case it can be */
  private readonly stems = new Map<string, Stem[]>()
  /** every ending any name takes, longest first */
  private readonly suffixes: string[] = []
  /** words too short to trust in lowercase: they need their capital */
  private readonly short = new Set<string>()
  /** a headword as it is written, by its normalized key */
  private readonly written = new Map<string, string>()

  constructor(language: string, file: DictionaryFile) {
    this.language = language
    this.file = file
    const names = file.names ?? {}
    // a diminutive belongs to the name it came from; a word that is a name in its own right belongs to itself
    const owner = new Map<string, string>()
    const claim = (word: string, key: string) => { const w = norm(word); if (!owner.has(w)) owner.set(w, key) }
    for (const head of Object.keys(names)) claim(head, norm(head))
    for (const [head, dims] of Object.entries(names)) for (const d of [...dims, ...dims.flatMap((x) => derivedForms(x))]) claim(d, norm(head))
    const suffixSet = new Set<string>()
    for (const [head, dims] of Object.entries(names)) {
      const key = owner.get(norm(head)) ?? norm(head)
      this.written.set(key, head)
      for (const word of [head, ...dims, ...dims.flatMap((x) => derivedForms(x))]) this.addWord(word, key, suffixSet)
      for (const spelling of [head, ...(file.latin?.[head] ?? [])]) if (isLatin(spelling)) this.addLatin(spelling, key)
      if (!isLatin(head)) for (const t of translitVariants(head)) this.addLatin(t, key)
    }
    for (const spellings of Object.values(file.latin ?? {})) for (const s of spellings) if (isLatin(s)) this.addLatin(s, owner.get(norm(s)) ?? norm(s))
    this.suffixes.push(...[...suffixSet].filter((s) => s).sort((a, b) => b.length - a.length))
  }

  private addWord(word: string, key: string, suffixSet: Set<string>) {
    if (isLatin(word)) { this.addLatin(word, key); return }
    if (word.length <= 4) this.short.add(norm(word))
    const n = norm(word)
    this.exact.set(n, new Set([...(this.exact.get(n) ?? []), key]))
    const decl = firstDecl(word)
    if (!decl || !decl.suffixes.length) return
    for (const s of decl.suffixes) suffixSet.add(s)
    this.stems.set(decl.stem, [...(this.stems.get(decl.stem) ?? []), { word: key, suffixes: decl.suffixes }])
  }

  private addLatin(word: string, key: string) {
    const l = word.toLowerCase()
    if (l.length <= 4) this.short.add(l)
    this.exact.set(l, new Set([...(this.exact.get(l) ?? []), key]))
    // ASR can write a Latin name in Cyrillic letters
    for (const c of lat2cyr(word)) this.exact.set(norm(c), new Set([...(this.exact.get(norm(c)) ?? []), key]))
  }

  /** the headword a written word is a form of, or null: one word of text, with its own capitalisation */
  wordHeadword(token: string): string | null {
    const n = norm(token)
    const direct = this.exact.get(n)
    if (direct) {
      if (this.short.has(n) && token[0] !== token[0].toUpperCase()) return null
      return this.written.get([...direct][0]) ?? [...direct][0]
    }
    if (isLatin(token)) return null
    for (const suffix of this.suffixes) {
      if (n.length <= suffix.length || !n.endsWith(suffix)) continue
      const hits = this.stems.get(n.slice(0, -suffix.length))
      if (!hits) continue
      for (const hit of hits) {
        if (!hit.suffixes.includes(suffix)) continue
        if (this.short.has(hit.word) && token[0] !== token[0].toUpperCase()) continue
        return this.written.get(hit.word) ?? hit.word
      }
    }
    return null
  }

  /** a name's own forms: its diminutives with what they derive into, and its Latin spellings (for layer 1) */
  formsOf(headword: string): { dims: string[]; latin: string[] } {
    const key = norm(headword)
    const head = Object.keys(this.file.names ?? {}).find((h) => norm(h) === key)
    return {
      dims: head ? (this.file.names?.[head] ?? []).flatMap((d) => [d, ...derivedForms(d)]) : [],
      latin: head ? [head, ...(this.file.latin?.[head] ?? [])] : [headword],
    }
  }

  /** is this word shaped like one of this dictionary's names (any case), for the leak checks */
  isNameWord(token: string): boolean {
    if (this.wordHeadword(token) != null) return true
    return !isLatin(token) && token.length > 3 && isDimHeur(token)
  }
}

const compiled = new Map<string, NameDictionary | undefined>()
const fileOf = (id: string): DictionaryFile | undefined => {
  const name = `names.${id}.json`
  for (const [path, data] of Object.entries(files)) if (path.slice(path.lastIndexOf('/') + 1) === name) return data
  return undefined
}

/** the compiled dictionary for a language, shared and cached; undefined when there is no file for it */
export function dictionaryOf(language: string): NameDictionary | undefined {
  const cached = compiled.get(language)
  if (cached || compiled.has(language)) return cached
  const data = fileOf(language)
  if (!data) { compiled.set(language, undefined); return undefined }
  const dict = new NameDictionary(language, data)
  compiled.set(language, dict)
  return dict
}

/** brands, products and ordinary capitalized words the mask never hides */
export class Brands {
  private readonly keys = new Set<string>()
  private readonly long: string[] = []
  constructor(words: string[]) {
    for (const w of words) {
      const key = brandKey(w)
      if (!key) continue
      this.keys.add(key)
      if (key.length >= 7) this.long.push(key)
    }
  }
  /** is this written word (or phrase: spaces and dots are ignored) on the list, or one letter off a long one */
  ok(word: string): boolean {
    const key = brandKey(word)
    if (!key) return true
    if (this.keys.has(key)) return true
    return key.length >= 7 && this.long.some((b) => Math.abs(b.length - key.length) <= 1 && lev1(key, b))
  }
}

const brandFile = import.meta.glob<{ brands?: string[] }>('./dictionaries/brands.json', { eager: true, import: 'default' })
/** the shipped brand whitelist (dictionaries/brands.json) */
export const defaultBrands: Brands = new Brands(Object.values(brandFile).flatMap((f) => f.brands ?? []))
