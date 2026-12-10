import type { Chunk } from './chunker'
import { isSilenceGuess, isSubtitleCredit } from './hallucination'
import { parakeetPasses } from './parakeet'
import type { Line, Transcribe } from './transcribe'

export type GigaamReading = { text: string; tokens: string[]; timestamps: number[] }

/** the real noise rule lives in transcribe.ts, unexported; same rule here for dropping whisper-style noise tags */
const NOISE = /^[[(♪*].*[\])♪*]$|^[♪\s.]+$/

/** GigaAM's switch: on only when the user turned it on, the model is ready, it never failed, and the meeting's language is one it knows */
export function gigaamFor(o: { on: boolean; language: string | null | undefined; modelLanguages: readonly string[]; ready: boolean; failed: boolean }): { use: boolean; why: string } {
  if (!o.on) return { use: false, why: 'GigaAM is off' }
  if (!o.ready) return { use: false, why: 'the GigaAM model is not ready' }
  if (o.failed) return { use: false, why: 'GigaAM failed earlier in this session' }
  const language = o.language?.toLowerCase().trim()
  if (!language) return { use: false, why: 'language unknown (Multi-language): GigaAM stays off' }
  const base = language.split('-')[0]
  if (!o.modelLanguages.map((l) => l.toLowerCase()).includes(base)) return { use: false, why: `language ${language} is not one GigaAM knows (${o.modelLanguages.join(', ')})` }
  return { use: true, why: `GigaAM reads ${language}` }
}

const SENTENCE_END = /[.?!…]/u
/** a token may carry parakeet's word mark or just a space */
const clean = (t: string) => t.replace(/[▁]/gu, '')

/**
 * GigaAM's reading as lines on meeting time. Sentences are cut at . ? ! … where the tokens and their
 * times line up with the text; if they don't, the whole chunk is one line. Nothing is made up on faint
 * audio: short text or a silence guess there is dropped, like whisper's stock lines.
 */
export function gigaamLines(c: Chunk, r: GigaamReading): Line[] {
  const text = r.text.replace(/\s+/g, ' ').trim()
  if (!text || NOISE.test(text) || isSubtitleCredit(text) || isSilenceGuess(text)) return []
  // a faint sound: GigaAM, like whisper, makes short things up there
  const faint = c.clearMs !== undefined && c.clearMs < 300
  const wordCount = text.split(/\s+/).length
  if (faint && wordCount <= 3) return []

  // in ms: samples are 16 kHz
  const chunkEndMs = c.startMs + c.samples.length / 16
  // sentence pieces with their end offsets in the text
  const pieces: Array<{ text: string; end: number }> = []
  let start = 0
  for (let i = 0; i < text.length; i++) {
    if (SENTENCE_END.test(text[i]) && !SENTENCE_END.test(text[i + 1] ?? '')) {
      pieces.push({ text: text.slice(start, i + 1), end: i + 1 })
      start = i + 1
    }
  }
  if (start < text.length) pieces.push({ text: text.slice(start), end: text.length })

  // walk the tokens across the text: letters without spaces, so a token's span covers the spaces it skips
  const tokenEnds: number[] = []
  let at = 0
  for (let t = 0; t < r.tokens.length; t++) {
    const letters = clean(r.tokens[t]).replace(/[ \t\n]/gu, '')
    at += letters.length
    tokenEnds.push(at)
  }
  const lettersLength = text.replace(/ /g, '').length
  const aligned = r.tokens.length > 0 && at === lettersLength
  if (!aligned) return [{ track: c.track, startMs: Math.round(c.startMs), endMs: Math.round(chunkEndMs), text }]

  const lines: Line[] = []
  let consumed = 0
  let previousEnd = c.startMs
  for (const piece of pieces) {
    const sentence = piece.text.replace(/\s+/g, ' ').trim()
    if (!sentence || NOISE.test(sentence) || isSubtitleCredit(sentence)) {
      consumed = piece.end
      continue
    }
    // the last token that ends within this piece carries its end time
    let last = -1, first = -1
    for (let t = 0; t < tokenEnds.length; t++) {
      if (tokenEnds[t] > consumed && (first === -1)) first = t
      if (tokenEnds[t] <= piece.end && (last === -1 || t > last) && tokenEnds[t] > consumed) last = t
    }
    consumed = piece.end
    if (first === -1 || last === -1 || r.timestamps[first] === undefined || r.timestamps[last] === undefined) {
      lines.push({ track: c.track, startMs: Math.round(previousEnd), endMs: Math.round(chunkEndMs), text: sentence })
      previousEnd = chunkEndMs
      continue
    }
    const startMs = Math.max(previousEnd, Math.round(c.startMs + r.timestamps[first] * 1000))
    const endMs = Math.min(chunkEndMs, Math.round(c.startMs + r.timestamps[last] * 1000 + 100))
    lines.push({ track: c.track, startMs, endMs: Math.max(endMs, startMs), text: sentence })
    previousEnd = endMs
  }
  return lines
}

/** Two bad reads in a row turn GigaAM off for the rest of the session. */
const MAX_FAILURES = 2

/**
 * The old Transcribe with GigaAM in front: partials always go to the base reader, real chunks go to
 * GigaAM while `use()` says so. A failed read falls back to the base for that chunk; two in a row
 * turn GigaAM off (onFailed once). The user's stop is thrown through as it is, never counted a failure.
 */
export function withGigaam(base: Transcribe, o: { read(samples: Float32Array): Promise<GigaamReading>; use(language?: string): { use: boolean; why: string }; languageOf?(c: Chunk): string | undefined; onFailed?(error: unknown): void; signal?: AbortSignal; log?: (m: string) => void }): Transcribe {
  let failures = 0, disabled = false
  const read = async (c: Chunk): Promise<Line[]> => {
    let use = disabled ? { use: false, why: 'GigaAM is off after failures' } : o.use()
    if (!use.use) {
      // Multi-language needs one language-detection pass before the first language-specific reader can be selected.
      if (use.why === 'language unknown (Multi-language): GigaAM stays off') {
        const fallback = await base(c)
        const detectedLanguage = o.languageOf?.(c)
        use = disabled ? { use: false, why: 'GigaAM is off after failures' } : o.use(detectedLanguage)
        if (use.use) return readGigaam(c)
        return fallback
      }
      o.log?.(`GigaAM not used: ${use.why}`)
      return base(c)
    }
    return readGigaam(c)
  }
  const readGigaam = async (c: Chunk): Promise<Line[]> => {
    const passes = c.samples.length > 25 * 16000 ? parakeetPasses(c.samples) : [{ offset: 0, samples: c.samples }]
    const lines: Line[] = []
    try {
      for (const pass of passes) {
        const r = await o.read(pass.samples as Float32Array)
        lines.push(...gigaamLines({ ...c, startMs: c.startMs + pass.offset, samples: pass.samples as Float32Array }, r))
      }
    } catch (error) {
      if (o.signal?.aborted) throw error
      failures++
      o.log?.(`GigaAM read failed (${failures}): ${String(error)}`)
      if (failures >= MAX_FAILURES && !disabled) {
        disabled = true
        o.onFailed?.(error)
      }
      return base(c)
    }
    failures = 0
    return lines
  }
  return (c, opts) => (opts?.partial ? base(c, opts) : read(c))
}
