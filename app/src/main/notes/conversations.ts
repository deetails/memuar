import type { ConversationBoundary, ConversationReport, SummaryTemplate, SummaryTemplateRequest, SummaryTemplateRun } from '../../shared/summaryTemplates'
import type { Segment } from '../store'
import { enhance, NOTES_TOKENS, tidyNotes, transcriptText, type EnhanceInput, type Llm } from './enhance'

const boundaryTokens = 2048
const maxBoundaries = 200
/** A local model can spend its whole budget on a pretty-printed array: ask for one compact line and cap the count. */
const promptFor = (lines: string, max = maxBoundaries) => `Identify starts of distinct conversations or participant slots, not ordinary changes of topic within one conversation. Use only timestamps from the first column, in milliseconds. The first row of this window is context, not evidence of a boundary. Return only one JSON array, on a single line with no spaces or line breaks, of at most ${max} objects {"ms":1234,"uncertain":false}. Mark uncertain transitions with true. Return [] if there are none. Do not summarize the transcript or add anything outside the array.\n<transcript>\n${lines}\n</transcript>`

/** Reads an array of boundaries even when the model wrapped it in prose or was cut off by the token limit. */
function parseBoundaryResponse(raw: string): Array<{ ms: number; uncertain: boolean }> | null {
  const text = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '')
  const start = text.indexOf('[')
  const end = text.lastIndexOf(']')
  if (start !== -1) {
    const body = text.slice(start, end === -1 ? undefined : end + 1)
    try {
      const parsed: unknown = JSON.parse(body)
      if (Array.isArray(parsed)) return parsed as Array<{ ms: number; uncertain: boolean }>
    } catch { /* likely truncated: salvage the complete objects below */ }
  }
  // A truncated array keeps every object that was written whole.
  const rescued: Array<{ ms: number; uncertain: boolean }> = []
  for (const match of text.matchAll(/\{[^{}]*\}/g)) {
    try {
      const value: unknown = JSON.parse(match[0])
      if (value && typeof value === 'object' && Number.isSafeInteger((value as { ms?: unknown }).ms)
        && typeof (value as { uncertain?: unknown }).uncertain === 'boolean') rescued.push(value as { ms: number; uncertain: boolean })
    } catch { /* not an object this parser can use */ }
  }
  return rescued.length ? rescued : null
}

export async function detectBoundaries(segments: Segment[], llm: Llm, signal?: AbortSignal): Promise<ConversationBoundary[]> {
  const rows = segments.map(segment => `${segment.startMs} ${transcriptText([segment])}`)
  if (rows.length < 2) return []
  const tokens = await llm.count(rows)
  const budget = llm.contextSize - boundaryTokens - 64 - (await llm.count([promptFor('')]))[0]
  if (budget < 1) throw new Error('Model context is too small for conversation detection')
  const found = new Map<number, boolean>()
  for (let from = 0; from < rows.length;) {
    signal?.throwIfAborted()
    let to = from, cost = 0
    while (to < rows.length && cost + tokens[to] + 1 <= budget) cost += tokens[to++] + 1
    if (to === from) throw new Error('A transcript segment exceeds the boundary detection context')
    let prompt = promptFor(rows.slice(from, to).join('\n'))
    while ((await llm.count([prompt]))[0] + boundaryTokens + 64 > llm.contextSize && to > from + 1) {
      to--
      prompt = promptFor(rows.slice(from, to).join('\n'))
    }
    if ((await llm.count([prompt]))[0] + boundaryTokens + 64 > llm.contextSize) throw new Error('A boundary detection window exceeds the model context')
    const ask = async (end: number, temperature: number) => {
      const allowed = new Set(segments.slice(from + 1, end).map(segment => segment.startMs))
      if (!allowed.size) return new Map<number, boolean>()
      const limit = Math.min(maxBoundaries, allowed.size)
      const raw = await llm.chat(promptFor(rows.slice(from, end).join('\n'), limit), () => {}, { maxTokens: boundaryTokens, temperature })
      signal?.throwIfAborted()
      const parsed = parseBoundaryResponse(raw)
      if (!parsed) return undefined
      const result = new Map<number, boolean>()
      for (const boundary of parsed) {
        if (!boundary || !allowed.has(boundary.ms) || typeof boundary.uncertain !== 'boolean' || boundary.ms <= segments[0].startMs) continue
        result.set(boundary.ms, (result.get(boundary.ms) ?? true) && boundary.uncertain)
      }
      return result
    }
    let result = await ask(to, 0.1)
    if (!result) {
      // One colder, smaller try. Any rows dropped here are read again by the next window.
      const smaller = Math.max(from + 1, to - Math.max(1, Math.floor((to - from) / 3)))
      console.error('boundary detection: unreadable JSON, retrying with a smaller window', `${segments[from]?.meetingId ?? ''} ${from}-${to}`)
      if (smaller < to) { to = smaller; result = await ask(to, 0) }
    }
    if (!result) console.error('boundary detection: still unreadable, treating the window as one conversation', `${segments[from]?.meetingId ?? ''} ${from}-${to}`)
    else for (const [ms, uncertain] of result) found.set(ms, (found.get(ms) ?? true) && uncertain)
    if (to === rows.length) break
    // Overlap to retain both sides of a transition near the end of one window.
    from = Math.max(from + 1, to - Math.min(24, Math.max(1, Math.floor((to - from) / 8))))
  }
  if (found.size > maxBoundaries) throw new Error('Too many detected conversation boundaries')
  return [...found].sort(([a], [b]) => a - b).map(([ms, uncertain]) => ({ ms, uncertain }))
}

export function boundaryEdits(raw: unknown): ConversationBoundary[] {
  if (!Array.isArray(raw) || raw.length > maxBoundaries) throw new Error('Invalid conversation boundaries')
  let previous = 0
  return raw.map(value => {
    if (!value || !Number.isSafeInteger(value.ms) || value.ms <= previous || typeof value.uncertain !== 'boolean') throw new Error('Invalid conversation boundary')
    previous = value.ms
    return { ms: previous, uncertain: value.uncertain }
  })
}

/** An omitted selection keeps the saved preference. A null selection requests Automatic. */
export function summaryTemplateRequest(raw: unknown, list: () => SummaryTemplate[]): SummaryTemplateRequest | undefined | false {
  if (raw == null) return undefined
  if (typeof raw !== 'object' || Array.isArray(raw)) return false
  const { selection, boundaries } = raw as SummaryTemplateRequest
  if (selection != null && (typeof selection !== 'string' || !list().some(template => template.id === selection))) return false
  try { return { selection, ...(boundaries !== undefined ? { boundaries: boundaryEdits(boundaries) } : {}) } }
  catch { return false }
}

export async function conversationReports(input: EnhanceInput, llm: Llm, onPart: (part: number, of: number) => void, previous?: SummaryTemplateRun | null, edits?: ConversationBoundary[], russian = false) {
  const { signal, template } = input
  if (!template) throw new Error('A conversation template is required')
  const segments = [...input.segments].sort((a, b) => a.startMs - b.startMs)
  const end = segments.reduce((max, segment) => Math.max(max, segment.endMs), 0)
  const boundaries = edits ?? await detectBoundaries(segments, llm, signal)
  if (boundaries.some(({ ms }) => ms <= (segments[0]?.startMs ?? 0) || ms >= end)) throw new Error('Conversation boundary is outside the transcript')
  const starts = [0, ...boundaries.map(({ ms }) => ms)]
  const saved = new Map(previous?.reports?.map(report => [`${report.start}:${report.end}`, report]))
  const reports: ConversationReport[] = []
  const passTwo = 'Write only the per-conversation report for this transcript slice. Boundary detection is finished. Do not write boundaries, part numbers, or an overall recap. Ignore template instructions for those steps.'
  for (const [index, start] of starts.entries()) {
    signal?.throwIfAborted()
    const stop = starts[index + 1] ?? end
    const slice = segments.filter(segment => segment.startMs >= start && segment.startMs < stop)
    if (!slice.length && segments.length) throw new Error('Each conversation must contain transcript text')
    const source = createHash('sha256').update(JSON.stringify([slice, template.prompt, template.participants, input.meeting.title, input.words, input.note?.trim() || null])).digest('hex')
    const cached = saved.get(`${start}:${stop}`)
    if (cached?.source === source) { reports.push(cached); continue }
    onPart(index + 1, starts.length)
    const markdown = await enhance({ ...input, mine: '', titleLater: undefined, segments: slice, template: { ...template, prompt: `${template.prompt}\n\n${passTwo}` } }, llm, () => {})
    reports.push({ start, end: stop, markdown, source })
  }
  const time = (ms: number) => [Math.floor(ms / 3_600_000), Math.floor(ms / 60_000) % 60, Math.floor(ms / 1_000) % 60].map(value => String(value).padStart(2, '0')).join(':')
  const heading = russian ? 'Разговор' : 'Conversation'
  const blocks = reports.map(({ start, end: stop, markdown }, index) =>
    `## ${heading} ${index + 1} (${time(start)}–${time(stop)})${boundaries[index - 1]?.uncertain ? ' ⚠' : ''}\n${markdown.replace(/^(#{1,2})(?= )/gm, '##$1')}`)
  if (template.recap && reports.length > 1) {
    const recap = (text: string) => `Write only the overall recap from these separate conversation reports. Follow the template's recap instructions where applicable. Do not invent facts.\n${template.prompt}\n<reports>\n${text}\n</reports>`
    const recapTokens = Math.min(NOTES_TOKENS, 1000)
    let count = Math.max(1, ...reports.map(report => report.markdown.length))
    let prompt = recap('')
    while (count > 0) {
      prompt = recap(reports.map((report, i) => `${i + 1}. ${report.markdown.slice(0, count)}`).join('\n'))
      if ((await llm.count([prompt]))[0] + recapTokens + 64 <= llm.contextSize) break
      count = Math.floor(count / 2)
    }
    // A recap that cannot fit is left out: the separate conversations already carry the summary.
    if (!count) console.error('conversation recap skipped: it exceeds the model context')
    else {
      signal?.throwIfAborted()
      blocks.push(tidyNotes(await llm.chat(prompt, () => {}, { maxTokens: recapTokens }), true))
    }
  }
  signal?.throwIfAborted()
  return { markdown: blocks.join('\n\n'), boundaries, reports }
}
import { createHash } from 'node:crypto'
