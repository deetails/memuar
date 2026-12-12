import { describe, expect, it } from 'vitest'
import { defaultWhat, previewSpans, restoreStatusLines, reviewCountsLine, tableCountsLine, findingSource } from '../src/renderer/src/components/mask/maskUi'
import type { MaskCounts } from '../src/shared/mask/mask'

/**
 * The review screen's pure pieces: line counts, preview highlighting, restore status lines. The words in these
 * tests are made up (Анна Петрова, ООО «Ромашка», Nordvik) — nothing came from a real meeting.
 */

const counts = (over: Partial<MaskCounts> = {}): MaskCounts =>
  ({ people: 2, companies: 1, contacts: 3, places: 0, amounts: 1, other: 0, cutLines: 0, attention: 2, ...over })

describe('the review screen numbers', () => {
  it('builds one numbers-only found line', () => {
    expect(reviewCountsLine(counts())).toBe('Found: 2 people · 1 companies · 3 contacts · 1 amounts · 2 doubtful')
  })
  it('builds the table counters line for settings', () => {
    expect(tableCountsLine(counts())).toBe('2 people · 1 companies')
  })
  it('names each finding source', () => {
    expect(findingSource('possible')).toBe('possible name')
    expect(findingSource('calendar')).toBe('calendar')
  })
  it('opens on the summary when there is one, else on the transcript', () => {
    expect(defaultWhat(true)).toBe('summary')
    expect(defaultWhat(false)).toBe('transcript')
  })
})

describe('the preview highlighting', () => {
  const found = [
    { value: 'Анна Петрова', category: 'people' as const, highlightOnly: false },
    { value: 'ООО «Ромашка»', category: 'company' as const, highlightOnly: false },
    { value: 'Nordvik', category: 'company' as const, highlightOnly: true },
  ]
  it('splits a line into plain and found pieces, longest context first', () => {
    const spans = previewSpans('Анна Петрова из ООО «Ромашка» и Nordvik', found)
    expect(spans).toEqual([
      { text: 'Анна Петрова', kind: 'people' },
      { text: ' из ', },
      { text: 'ООО «Ромашка»', kind: 'company' },
      { text: ' и ' },
      { text: 'Nordvik', kind: 'possible' },
    ])
  })
  it('leaves a plain line untouched', () => {
    expect(previewSpans('No names here', found)).toEqual([{ text: 'No names here' }])
  })
  it('keeps overlapping words from double-highlighting', () => {
    const spans = previewSpans('Анна Петрова пришла', [{ value: 'Анна', category: 'people', highlightOnly: false }, { value: 'Анна Петрова', category: 'people', highlightOnly: false }])
    expect(spans.filter((s) => s.kind)).toHaveLength(1)
    expect(spans[0]).toEqual({ text: 'Анна Петрова', kind: 'people' })
  })
})

describe('the restore status lines', () => {
  it('reports the restored count, every unknown code and the initial-form caveat', () => {
    const lines = restoreStatusLines({ restored: 4, unknownCodes: ['[Person-9]'], unavailable: 0 })
    expect(lines[0]).toBe('Restored codes: 4.')
    expect(lines[1]).toContain('[Person-9]')
    expect(lines[1]).toContain('not in the code table')
    expect(lines.at(-1)).toContain('initial form')
    expect(lines).toHaveLength(3)
  })
  it('adds the unavailable line only when there are sealed rows', () => {
    const lines = restoreStatusLines({ restored: 0, unknownCodes: [], unavailable: 2 })
    expect(lines.at(-1)).toContain('could not be decrypted')
  })
})
