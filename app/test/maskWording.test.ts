import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { LOCALES } from '../src/shared/i18n'
import { describe, expect, it } from 'vitest'
// @ts-expect-error plain JS script
import { i18nKeys } from '../scripts/i18n-keys.mjs'

/**
 * The mask's wording is lawyer-checked: the tables may never promise safety or name the law where it does not
 * belong. Every mask string (the key is the English text; the mask's keys are recognized by the phrases below)
 * is checked in every locale against the forbidden stems. The 152-ФЗ sentence is the one allowed exception: its
 * "anonymous" is a negation, so its key is excluded from the anonymous stems but the other stems still apply.
 */

const dir = join(__dirname, '../src/shared/locales')
const load = (id: string): Record<string, unknown> => JSON.parse(readFileSync(join(dir, `${id}.json`), 'utf8'))
const forms = (v: unknown): string[] => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v as Record<string, string>) : [])

const MASK_KEYS = [
  'Name mask', 'Show mask items', 'Code language', 'Code table', 'Show amounts', 'When something doubtful is found',
  'Name dictionaries', 'Never hide (my words)', 'More about the mask', 'Restore names', 'Restore names from the clipboard…',
  'Copy with mask', 'Copy with mask…', 'Copy with names', 'Save with mask…', 'Export Markdown with mask…',
  'You are turning on the name mask', 'Review before sharing — “{title}”', 'Before the mask', 'After the mask — what goes out',
  'The mask cannot be turned on: the system key storage is unavailable on this computer.',
  'The mask helps lower the risk. {app} sends nothing itself.', '{app} sends nothing itself.',
  'The mask does not replace the participants’ consent to recording the meeting and to sharing its text with third parties, including AI services. That is your responsibility.',
  'The mask does not replace the participants’ consent to recording the meeting and to sharing its text with AI services; the user is responsible for that.',
  'The search is automatic and may miss a name, a job title, a city or a recognizable detail. Check the text before sending.',
  'The search is automatic and may miss a name or a recognizable detail — check the text before sending.',
  'Only this computer knows what a code stands for. Losing or leaking the code table reveals the names.',
  'If the code table leaks, the names are revealed.',
  'The mask replaces names, companies and contacts with codes before you yourself send the text to an AI service.',
  'Optional, off by default. The mask replaces names, companies and contacts with codes before you yourself send the text to an AI service; the table stays on this computer.',
  'The mask replaces names, companies and contacts with codes before you yourself send the text to an AI service; the table stays on this computer. This is pseudonymization: the codes are reversible, and the text remains personal data.',
]

/** stems that must appear in no mask string, in any language (case-insensitive) */
const FORBIDDEN: Array<[string, RegExp]> = [
  ['anonymize/anonymous/anonym…', /anonym/i],
  ['аноним/анонім…', /аноним|анонім/i],
  ['guarantee/guarant…', /guarant|garant/i],
  ['compliant/compliance', /compli|conform/i],
  ['обезлич… (outside the 152-ФЗ sentence)', /обезлич/i],
  ['«находит все имена» / finds all', /находит все|finds all|alle Namen gefunden|trova tutti/i],
  ['«полностью защищает» / fully protects', /полностью защищ|fully protect|vollständig schütz|entièrement protég/i],
  ['«юридически безопасно»', /юридически безопасн|legally safe|juristisch sicher/i],
  ['«можно передавать без согласия»', /без согласия можно|without consent (you )?may (share|send)|ohne einwilligung/i],
  ['«данные больше не персональные»', /больше не персональн|no longer personal data|nicht mehr personenbezogen/i],
  ['«безопасно для любых ИИ-сервисов»', /безопасно для (любых|всех)|safe for any AI|gefahrlos/i],
  ['«никуда не копируется»', /никуда не копируется|is nowhere copied|nirgendwo kopiert/i],
  ['«соответствует 152-ФЗ / GDPR»', /соответствует 152|complies with (gdpr|152)|gdpr compliant|entspricht.*dsgvo/i],
]

/** the one key where «обезличенным» and "anonymous" are lawful (the negation in the 152-ФЗ line) */
const LAW_NEGATION_KEY = 'The mask does not make the text anonymous data under data protection law and is not a legal basis for sharing it.'

const isMaskTable = (key: string): boolean => MASK_KEYS.includes(key) || key === LAW_NEGATION_KEY ||
  /mask|маск|Maske|masque|máscara|Maschera|マスク|마스크|遮罩|قناع|מסכת|маску|маска/i.test(key)

describe('the mask wording', () => {
  it('has its lawyer-checked keys in the app source', () => {
    const keys: string[] = i18nKeys()
    for (const key of MASK_KEYS) expect(keys).toContain(key)
  })

  for (const { id } of LOCALES) {
    it(`carries no forbidden promise in ${id}`, () => {
      const table = load(id)
      const maskEntries = Object.entries(table).filter(([key]) => isMaskTable(key))
      expect(maskEntries.length).toBeGreaterThan(0)
      for (const [key, value] of maskEntries) {
        const texts = forms(value)
        expect(texts.length).toBeGreaterThan(0)
        for (const text of texts) {
          const lawLine = key === LAW_NEGATION_KEY || text === load(id)[LAW_NEGATION_KEY]
          for (const [label, re] of FORBIDDEN) {
            // the 152-ФЗ sentence is the one place «обезлич/anonymous» is lawful (it is a negation)
            if (lawLine && (label.startsWith('anonym') || label.startsWith('аноним') || label.startsWith('анонім') || label.startsWith('обезлич'))) continue
            expect([id, key, text].join(' | ')).not.toMatch(re)
          }
        }
      }
    })
  }
})
