import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { NameDictionary, dictionaryLanguages, dictionaryOf, registryFrom, languageOf } from '../src/shared/mask/dictionaries'

/** the dictionaries: files that make a language, their NOTICE, and no network anywhere near them */

describe('mask dictionaries', () => {
  it('the registry has Russian and English, built from the files that are here', () => {
    expect(dictionaryLanguages()).toContain('ru')
    expect(dictionaryLanguages()).toContain('en')
    expect(dictionaryOf('ru')?.language).toBe('ru')
    expect(dictionaryOf('en')?.language).toBe('en')
    // files that are not names.<id>.json are not languages
    expect(languageOf('brands.json')).toBeNull()
    expect(languageOf('names.json')).toBeNull()
    expect(languageOf('common.ru.json')).toBeNull()
  })

  it('picks up a new language from a file with that name (a fixture, not the shipped folder)', () => {
    const fixture = {
      'names.ru.json': { language: 'ru', names: { Анна: [] } },
      'names.en.json': { language: 'en', names: { Anna: [] } },
      'names.de.json': { language: 'de', names: { Hans: ['Hansi'] } },
    }
    expect(registryFrom(fixture)).toEqual(['de', 'en', 'ru'])
    expect(registryFrom({ ...fixture, 'names.fr-FR.json': { language: 'fr-FR', names: { Marc: [] } } })).toEqual(['de', 'en', 'fr-FR', 'ru'])
    // a file without names is not a dictionary
    expect(registryFrom({ ...fixture, 'names.it.json': { language: 'it' } })).toEqual(['de', 'en', 'ru'])
  })

  it('the dictionary matches names in cases, diminutives, transliteration and Latin spellings', () => {
    const dict = dictionaryOf('ru')!
    expect(dict.wordHeadword('Анна')).toBe('Анна')
    expect(dict.wordHeadword('Анне')).toBe('Анна')
    expect(dict.wordHeadword('Анной')).toBe('Анна')
    expect(dict.wordHeadword('Ваней')).toBe('Иван')
    expect(dict.wordHeadword('Сашка')).toBe('Александр')
    expect(dict.wordHeadword('анна')).toBeNull() // a short word needs its capital
    expect(dict.wordHeadword('Иванову')).toBeNull() // surnames are not first names
    const en = dictionaryOf('en')!
    expect(en.wordHeadword('Michael')).toBe('Michael')
    expect(en.wordHeadword('Micky')).toBe('Michael')
    expect(en.wordHeadword('Robert')).toBe('Robert')
    expect(en.wordHeadword('john')).toBeNull() // too short to trust lowercase
  })

  it('every dictionary file names its language and holds names and Latin spellings', () => {
    const dir = join(__dirname, '../src/shared/mask/dictionaries')
    for (const file of readdirSync(dir).filter((f) => /^names\..*\.json$/.test(f))) {
      const data = JSON.parse(readFileSync(join(dir, file), 'utf8'))
      expect(data.language, file).toBe(languageOf(file))
      expect(Object.keys(data.names ?? {}).length, file).toBeGreaterThan(50)
      for (const value of Object.values(data.names ?? {})) expect(Array.isArray(value)).toBe(true)
    }
    // the brand list is words only: no people, no logos, nothing to download
    const brands = JSON.parse(readFileSync(join(dir, 'brands.json'), 'utf8')).brands as string[]
    expect(brands.length).toBeGreaterThan(500)
    expect(brands).toContain('ChatGPT')
    expect(brands).toContain('Zoom')
    expect(brands).toContain('Notion')
    expect(brands).toContain('ElevenLabs')
    for (const person of ['Porter', 'Kotler', 'Maslow', 'Drucker', 'Goldratt', 'Ansoff', 'Eliyahu']) expect(brands).not.toContain(person)
  })

  it('the NOTICE says where every file came from', () => {
    const notice = readFileSync(join(__dirname, '../src/shared/mask/dictionaries/NOTICE.md'), 'utf8')
    expect(notice).toContain('MIT')
    expect(notice).toContain('mask_transcript')
    for (const file of ['names.ru.json', 'names.en.json', 'brands.json']) expect(notice).toContain(file)
    // no license text says share-alike
    expect(notice).not.toMatch(/CC BY-SA|ODbL|GPL/)
  })

  it('the folder is bundled: the registry is built from the files at build time, so whatever is here is in the app', () => {
    // import.meta.glob inlines these files into the main bundle (electron-vite), so the languages the registry
    // lists are exactly the languages shipped; nothing else needs packaging. The NOTICE rides along in the
    // source folder and is checked into git beside the files it describes.
    expect(existsSync(join(__dirname, '../src/shared/mask/dictionaries/NOTICE.md'))).toBe(true)
    const config = readFileSync(join(__dirname, '../electron.vite.config.ts'), 'utf8')
    expect(config).toContain('main:')
    const compile = new NameDictionary('ru', JSON.parse(readFileSync(join(__dirname, '../src/shared/mask/dictionaries/names.ru.json'), 'utf8')))
    expect(compile.wordHeadword('Ивану')).toBe('Иван')
    // a real build inlines the dictionaries: the registry served to the app is the files that are here
    expect(dictionaryLanguages()).toEqual(['en', 'ru'])
  })
})

describe('the mask never talks to the network', () => {
  it('no mask module imports net, fetch or http', () => {
    const modules = [...readdirSync(join(__dirname, '../src/shared/mask')).map((f) => join(__dirname, '../src/shared/mask', f)),
      ...readdirSync(join(__dirname, '../src/main/mask')).map((f) => join(__dirname, '../src/main/mask', f))]
      .filter((f) => f.endsWith('.ts'))
      .map((f) => readFileSync(f, 'utf8'))
    expect(modules.length).toBeGreaterThanOrEqual(8)
    for (const code of modules) {
      expect(code).not.toMatch(/\bfrom\s+'(node:)?(net|https?|dgram)/)
      expect(code).not.toMatch(/\bfetch\s*\(/)
      expect(code).not.toMatch(/proxyFetch/)
    }
  })
})
