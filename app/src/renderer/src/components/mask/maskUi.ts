/**
 * The mask screens' small pure pieces: the lines they build, the labels sources get, and the highlighting of the
 * preview. Everything here is renderer-side and testable without a bridge; the model itself always comes from
 * main (shared/mask/api.ts). No name ever crosses into a log.
 */
import { t } from '../../../../shared/i18n'
import { productName } from '../../../../shared/project'
import type { MaskCategory, MaskCounts, MaskSource } from '../../../../shared/mask/mask'
import type { MaskUnmaskTextResult } from '../../../../shared/mask/api'

/** the short word a finding's source becomes on the review screen */
export const findingSource = (source: MaskSource): string => ({
  calendar: t('calendar'),
  speaker: t('speaker'),
  myName: t('my name'),
  people: t('people'),
  dictionary: t('dictionary'),
  pattern: t('pattern'),
  manual: t('manual'),
  possible: t('possible name'),
})[source]

/** «Найдено: людей N · компаний N · контактов N · сумм N · сомнительное N» — numbers only, one line */
export const reviewCountsLine = (counts: MaskCounts): string =>
  t('Found: {people} people · {companies} companies · {contacts} contacts · {amounts} amounts · {doubtful} doubtful', {
    people: counts.people, companies: counts.companies, contacts: counts.contacts, amounts: counts.amounts, doubtful: counts.attention,
  })

/** the settings row's table counters: people and companies the encrypted table holds */
export const tableCountsLine = (counts: MaskCounts): string =>
  t('{people} people · {companies} companies', counts)

/** which part of the meeting the review screen opens on: the summary when there is one, else the transcript */
export function defaultWhat(hasSummary: boolean): 'summary' | 'transcript' {
  return hasSummary ? 'summary' : 'transcript'
}

/** one piece of a preview line: plain text, or a word the mask found */
export type Span = { text: string; kind?: 'people' | 'company' | 'contact' | 'amount' | 'possible' }

/**
 * Splits a preview line into plain and found pieces for the highlighting. The values are the finding values of the
 * same meeting (shown locally only); a word can appear several times, longest match first so «Анна Петрова» wins
 * over «Анна». Possible names (highlight-only) get their own dotted kind.
 */
export function previewSpans(line: string, found: Array<{ value: string; category: MaskCategory; highlightOnly: boolean }>): Span[] {
  const hits: Array<{ start: number; end: number; kind: Span['kind'] }> = []
  // longest words first, so «Анна Петрова» wins over «Анна» before the overlaps are dropped
  for (const { value, category, highlightOnly } of [...found].sort((a, b) => b.value.length - a.value.length)) {
    if (!value) continue
    let at = line.indexOf(value)
    while (at !== -1) {
      const kind = highlightOnly ? 'possible' : category === 'place' || category === 'other' ? 'company' : category
      if (!hits.some((h) => at < h.end && h.start < at + value.length)) hits.push({ start: at, end: at + value.length, kind })
      at = line.indexOf(value, at + value.length)
    }
  }
  hits.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start))
  const spans: Span[] = []
  let at = 0
  for (const hit of hits) {
    if (hit.start > at) spans.push({ text: line.slice(at, hit.start) })
    spans.push({ text: line.slice(hit.start, hit.end), kind: hit.kind })
    at = hit.end
  }
  if (at < line.length) spans.push({ text: line.slice(at) })
  return spans
}

/** the status lines the restore dialog shows under the result: restored, unknown codes, and the caveats */
export function restoreStatusLines(result: { restored: number; unknownCodes: string[]; unavailable: number }): string[] {
  const lines = [t('Restored codes: {count}.', { count: result.restored })]
  for (const code of result.unknownCodes) lines.push(t('Code {code} is not in the code table — left as it is. The AI may have made it up.', { code }))
  lines.push(t('Names come back in their initial form, so it reads “Remind Ivan”. Context-aware forms later.'))
  if (result.unavailable > 0) lines.push(t('Some codes could not be decrypted on this computer: {count}.', { count: result.unavailable }))
  return lines
}

/** the restore dialog's subtitle */
export const restoreSubtitle = (): string =>
  t('Paste the AI service’s answer — {app} will put the real names back from the code table on this computer.', { app: productName })
