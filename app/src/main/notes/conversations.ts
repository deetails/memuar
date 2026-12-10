import type { ConversationBoundary, ConversationReport, SummaryTemplate, SummaryTemplateRequest, SummaryTemplateRun } from '../../shared/summaryTemplates'
import type { Segment } from '../store'
import { enhance, NOTES_TOKENS, tidyNotes, transcriptText, type EnhanceInput, type Llm } from './enhance'

const boundaryTokens = 2048
const maxBoundaries = 200
const promptFor = (lines: string) => `Identify starts of distinct conversations or participant slots, not ordinary changes of topic within one conversation. Use only timestamps from the first column, in milliseconds. The first row of this window is context, not evidence of a boundary. Return only a JSON array of objects {"ms":1234,"uncertain":false}. Mark uncertain transitions with true. Return [] if there are none. Do not summarize the transcript.\n<transcript>\n${lines}\n</transcript>`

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
    const allowed = new Set(segments.slice(from + 1, to).map(segment => segment.startMs))
    if (allowed.size) {
      const raw = await llm.chat(prompt, () => {}, { maxTokens: boundaryTokens, temperature: 0.1 })
      signal?.throwIfAborted()
      const json = raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi, '')
      const parsed: unknown = JSON.parse(json)
      if (!Array.isArray(parsed)) throw new Error('Invalid conversation boundary response')
      for (const boundary of parsed) {
        if (!boundary || !allowed.has(boundary.ms) || typeof boundary.uncertain !== 'boolean' || boundary.ms <= segments[0].startMs) continue
        found.set(boundary.ms, (found.get(boundary.ms) ?? true) && boundary.uncertain)
      }
    }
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
    if (!count) throw new Error('Conversation recap exceeds the model context')
    signal?.throwIfAborted()
    blocks.push(tidyNotes(await llm.chat(prompt, () => {}, { maxTokens: recapTokens }), true))
  }
  signal?.throwIfAborted()
  return { markdown: blocks.join('\n\n'), boundaries, reports }
}
import { createHash } from 'node:crypto'
