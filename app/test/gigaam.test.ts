import { describe, expect, it, vi } from 'vitest'
import type { Chunk } from '../src/main/asr/chunker'
import { gigaamFor, gigaamLines, withGigaam, type GigaamReading } from '../src/main/asr/gigaam'
import type { Line, Transcribe } from '../src/main/asr/transcribe'

/** a chunk with this much clear speech in it */
const chunk = (track: 'me' | 'them', startMs: number, sec = 10, clearMs: number | undefined = sec * 800): Chunk => ({ track, startMs, samples: new Float32Array(16000 * sec), clearMs })

/** a reading whose tokens spell the text, each 0.5 s apart */
const says = (text: string, startS = 0): GigaamReading => {
  const tokens: string[] = []
  const timestamps: number[] = []
  let at = startS
  for (const word of text.split(' ')) {
    tokens.push(`▁${word}`)
    timestamps.push(at)
    at += word.length * 0.1 + 0.1
  }
  return { text, tokens, timestamps }
}

describe('gigaamFor', () => {
  const good = { on: true, language: 'ru', modelLanguages: ['ru'], ready: true, failed: false }
  it('is on when everything matches', () => {
    expect(gigaamFor(good)).toEqual({ use: true, why: expect.any(String) })
  })
  it('takes a region code as its language', () => {
    expect(gigaamFor({ ...good, language: 'ru-RU' }).use).toBe(true)
  })
  it('is off when the switch is off, or the model is not ready, or it failed before', () => {
    expect(gigaamFor({ ...good, on: false }).use).toBe(false)
    expect(gigaamFor({ ...good, ready: false }).use).toBe(false)
    expect(gigaamFor({ ...good, failed: true }).use).toBe(false)
  })
  it('is off with a reason for an unknown language', () => {
    expect(gigaamFor({ ...good, language: 'en' }).use).toBe(false)
    expect(gigaamFor({ ...good, language: 'en' }).why).toContain('en')
  })
  it('is off with a reason when the language is not known (Multi-language)', () => {
    const answer = gigaamFor({ ...good, language: null })
    expect(answer.use).toBe(false)
    expect(answer.why).toBeTruthy()
    expect(gigaamFor({ ...good, language: undefined }).use).toBe(false)
  })
})

describe('gigaamLines', () => {
  it('cuts two sentences into two lines with monotonic times on meeting time', () => {
    const c = chunk('me', 10_000)
    const lines = gigaamLines(c, says('Привет. Как дела?', 0.2))
    expect(lines.length).toBe(2)
    expect(lines[0].text).toBe('Привет.')
    expect(lines[1].text).toBe('Как дела?')
    expect(lines[0].startMs).toBe(10_000 + 200)
    expect(lines[0].endMs).toBeGreaterThan(lines[0].startMs)
    expect(lines[1].startMs).toBeGreaterThanOrEqual(lines[0].endMs - 100)
    for (const l of lines) expect(l.track).toBe('me')
  })
  it('one line for the whole chunk when tokens do not match the text', () => {
    const c = chunk('me', 1000, 2)
    const r: GigaamReading = { text: 'Привет, как дела?', tokens: [], timestamps: [] }
    const lines = gigaamLines(c, r)
    expect(lines.length).toBe(1)
    expect(lines[0]).toEqual({ track: 'me', startMs: 1000, endMs: 1000 + 2 * 1000, text: 'Привет, как дела?' })
    expect(lines[0].words).toBeUndefined()
  })
  it('drops subtitle credits', () => {
    const c = chunk('me', 0, 2)
    expect(gigaamLines(c, says('Субтитры сделал DimaTorzok'))).toEqual([])
    expect(gigaamLines(c, says('Продолжение следует'))).toEqual([])
  })
  it('drops noise and empty text', () => {
    const c = chunk('me', 0, 2)
    expect(gigaamLines(c, says(''))).toEqual([])
    expect(gigaamLines(c, says('♪'))).toEqual([])
  })
  it('drops a short line or a silence guess on a faint chunk', () => {
    const c = chunk('me', 0, 2, 100)
    expect(gigaamLines(c, says('Спасибо.'))).toEqual([])
    expect(gigaamLines(c, says('Хм.'))).toEqual([])
  })
  it('keeps a real sentence on a faint chunk', () => {
    const c = chunk('me', 0, 2, 100)
    const lines = gigaamLines(c, says('Мы обсуждали план на неделю подробно.'))
    expect(lines.length).toBe(1)
    expect(lines[0].text).toContain('план')
  })
})

describe('withGigaam', () => {
  const base = vi.fn(async (_c: Chunk, _o?: { partial?: boolean }): Promise<Line[]> => [{ track: 'me', startMs: 0, endMs: 100, text: 'base' }])
  const c = chunk('me', 0, 2)

  it('sends partials to the base reader always', async () => {
    base.mockClear()
    const t = withGigaam(base, { read: vi.fn(), use: () => ({ use: true, why: '' }), languageOf: () => undefined })
    await t(c, { partial: true })
    expect(base).toHaveBeenCalledTimes(1)
  })
  it('reads a real chunk with GigaAM when it is used', async () => {
    base.mockClear()
    const read = vi.fn(async (): Promise<GigaamReading> => says('Привет. Пока.', 0.1))
    const t = withGigaam(base, { read, use: () => ({ use: true, why: '' }) })
    const lines = await t(c)
    expect(read).toHaveBeenCalledTimes(1)
    expect(base).not.toHaveBeenCalled()
    expect(lines.length).toBe(2)
    expect(lines[0].text).toBe('Привет.')
  })
  it('falls back to base when GigaAM is not used', async () => {
    base.mockClear()
    const read = vi.fn()
    const t = withGigaam(base, { read, use: () => ({ use: false, why: 'off' }) })
    await t(c)
    expect(read).not.toHaveBeenCalled()
    expect(base).toHaveBeenCalledTimes(1)
  })
  it('one failed read falls back to base for that chunk', async () => {
    base.mockClear()
    const read = vi.fn(async () => { throw new Error('boom') })
    const t = withGigaam(base, { read, use: () => ({ use: true, why: '' }) })
    const lines = await t(c)
    expect(lines[0].text).toBe('base')
    expect(base).toHaveBeenCalledTimes(1)
  })
  it('after two failures in a row everything goes to base and onFailed fired once', async () => {
    base.mockClear()
    const read = vi.fn(async () => { throw new Error('boom') })
    const onFailed = vi.fn()
    const t = withGigaam(base, { read, use: () => ({ use: true, why: '' }), onFailed })
    await t(c)
    await t(c)
    await t(c)
    expect(base).toHaveBeenCalledTimes(3)
    expect(onFailed).toHaveBeenCalledTimes(1)
  })
  it('a success resets the failure count', async () => {
    base.mockClear()
    let fail = true
    const read = vi.fn(async (): Promise<GigaamReading> => { if (fail) throw new Error('boom'); return says('Ок.', 0) })
    const onFailed = vi.fn()
    const t = withGigaam(base, { read, use: () => ({ use: true, why: '' }), onFailed })
    await t(c)
    fail = false
    await t(c)
    fail = true
    await t(c)
    await t(c)
    expect(onFailed).toHaveBeenCalledTimes(1)
    expect(base).toHaveBeenCalledTimes(3)
  })
  it('a user stop is thrown through and not counted a failure', async () => {
    base.mockClear()
    const stop = new Error('stopped')
    const read = vi.fn(async () => { throw stop })
    const onFailed = vi.fn()
    const signal = new AbortController().signal
    // pre-abort: the wrapper must rethrow, not fall back
    const controller = new AbortController()
    controller.abort()
    const t = withGigaam(base, { read, use: () => ({ use: true, why: '' }), onFailed, signal: controller.signal })
    await expect(t(c)).rejects.toBe(stop)
    expect(base).not.toHaveBeenCalled()
    expect(onFailed).not.toHaveBeenCalled()
    void signal
  })
})
