import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BrowserWindow } from 'electron'
import { createModelReuse, reuseModel } from '../src/main/modelReuse'
import type { FoundModels } from '../src/shared/models'

const dir = (name: string) => mkdtempSync(join(tmpdir(), `yogurt-ask-${name}-`))
const shaOf = (content: string) => createHash('sha256').update(content).digest('hex')

/** A window like the app's: it loads the page a moment after it is created, and it can be closed. */
function fakeWindow() {
  const sent: { models: FoundModels['models'] }[] = []
  const listeners: (() => void)[] = []
  let loading = true
  let closed = false
  const win = {
    webContents: {
      isLoading: () => loading,
      once: (_event: string, cb: () => void) => { listeners.push(cb) },
      send: (_channel: string, payload: { models: FoundModels['models'] }) => { sent.push(payload) },
    },
    isDestroyed: () => closed,
    once: (_event: string, cb: () => void) => { listeners.push(cb) },
  } as unknown as BrowserWindow
  /** the page finished loading (the renderer can be told now) */
  const loaded = () => { loading = false; for (const l of [...listeners]) l() }
  /** the window was closed */
  const close = () => { closed = true; for (const l of [...listeners]) l() }
  return { win, sent, loaded, close }
}

const CONTENT = 'the model file'
const HASH = shaOf(CONTENT)
const model = () => ({ id: 'gemma-4-e4b', name: 'Gemma 4 E4B', items: [{ file: 'llm/gemma-4-E4B_q4_0-it.gguf', sha256: HASH, bytes: CONTENT.length }] })

/** a folder with a copy of the model, and the models folder it would be copied into */
function withCopy(name: string, files: { file: string; content: string }[] = [{ file: 'gemma-4-E4B_q4_0-it.gguf', content: CONTENT }]) {
  const other = dir(name)
  const models = dir(`${name}-models`)
  for (const f of files) writeFileSync(join(other, f.file), f.content)
  return { other, models }
}

/** the pending question is shared by the whole app, so every test settles it before the next one starts */
const open: { answer?(choice: 'use' | 'download'): void } = {}
afterEach(() => { open.answer?.('download'); open.answer = undefined })

describe('the question about the models on this computer', () => {
  it('reaches the renderer even when it was asked before the window finished loading', async () => {
    const { other, models } = withCopy('before-load')
    const { win, sent, loaded } = fakeWindow()
    const service = createModelReuse({ modelsDir: models, appSupport: dir('support'), home: '/home/julia', extra: other, window: () => win })
    const answer = service.ask([model()])
    open.answer = (c) => service.answer(c)
    // the window is still loading: nothing was sent yet
    expect(sent).toHaveLength(0)
    // the page comes up
    loaded()
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0].models[0].name).toBe('Gemma 4 E4B')
    expect(sent[0].models[0].source).toBe(other)
    expect(sent[0].models[0].bytes).toBe(CONTENT.length)
    // the pending question is there for a renderer that mounts later
    expect(service.take()?.models[0].id).toBe('gemma-4-e4b')
    service.answer('use')
    expect(await answer).toBe('use')
  })

  it('puts the model in Molva’s folder with its marker when the person says yes', async () => {
    const { other, models } = withCopy('use')
    const { win, loaded } = fakeWindow()
    const service = createModelReuse({ modelsDir: models, appSupport: dir('support'), home: '/home/julia', extra: other, window: () => win })
    const used = reuseModel({
      model: { name: 'Gemma 4 E4B', files: [{ file: 'llm/gemma-4-E4B_q4_0-it.gguf', sha256: HASH, bytes: CONTENT.length }] },
      modelsDir: models, folders: service.folders(),
      ask: () => service.ask([model()]),
      hashFile: async (path) => shaOf(readFileSync(path, 'utf8')),
    })
    open.answer = (c) => service.answer(c)
    loaded()
    await vi.waitFor(() => expect(service.take()).toBeDefined())
    service.answer('use')
    expect(await used).toBe(true)
    const target = join(models, 'llm/gemma-4-E4B_q4_0-it.gguf')
    expect(readFileSync(target, 'utf8')).toBe(CONTENT)
    expect(readFileSync(target + '.ok', 'utf8')).toBe(HASH)
    // the copy in the other folder is left alone
    expect(readFileSync(join(other, 'gemma-4-E4B_q4_0-it.gguf'), 'utf8')).toBe(CONTENT)
    expect(existsSync(join(other, 'gemma-4-E4B_q4_0-it.gguf.ok'))).toBe(false)
  })

  it('keeps the question when the window is closed, so it is asked again the next time the window opens', async () => {
    const { other, models } = withCopy('closed')
    const { win, loaded, close } = fakeWindow()
    const service = createModelReuse({ modelsDir: models, appSupport: dir('support'), home: '/home/julia', extra: other, window: () => win })
    const answer = service.ask([model()])
    open.answer = (c) => service.answer(c)
    loaded()
    await vi.waitFor(() => expect(service.take()).toBeDefined())
    // the window goes away: the question is not answered by that
    close()
    await new Promise(r => setTimeout(r, 10))
    expect(service.take()).toBeDefined()
    // the answer still comes when the person says it
    service.answer('use')
    expect(await answer).toBe('use')
  })

  it('downloads the model when no answer comes in time', async () => {
    vi.useFakeTimers()
    try {
      const { other, models } = withCopy('timeout')
      const { win, loaded } = fakeWindow()
      const service = createModelReuse({ modelsDir: models, appSupport: dir('support'), home: '/home/julia', extra: other, window: () => win })
      const answer = service.ask([model()])
      loaded()
      await vi.waitFor(() => expect(service.take()).toBeDefined())
      // ten minutes pass without an answer
      await vi.advanceTimersByTimeAsync(10 * 60 * 1000)
      expect(await answer).toBe('download')
      expect(existsSync(join(models, 'llm/gemma-4-E4B_q4_0-it.gguf'))).toBe(false)
    } finally { vi.useRealTimers() }
  })

  it('waits for a window to open when the app lives in the menu bar', async () => {
    const { other, models } = withCopy('menu-bar')
    const { win, sent, loaded } = fakeWindow()
    let opened: (() => void) | undefined
    const service = createModelReuse({
      modelsDir: models, appSupport: dir('support'), home: '/home/julia', extra: other,
      window: () => undefined,
      // the window opens a moment later, the way a click in the menu bar opens it
      waitForWindow: () => new Promise((resolve) => { opened = () => resolve(win) }),
    })
    const answer = service.ask([model()])
    open.answer = (c) => service.answer(c)
    // no window yet: nothing was sent, and the question waits
    expect(sent).toHaveLength(0)
    opened!()
    loaded()
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0].models[0].id).toBe('gemma-4-e4b')
    service.answer('use')
    expect(await answer).toBe('use')
  })

  it('shows a model that turns up while the dialog is open in the same dialog', async () => {
    const { other, models } = withCopy('later', [
      { file: 'gemma-4-E4B_q4_0-it.gguf', content: CONTENT },
      { file: 'Qwen3-1.7B-Q8_0.gguf', content: CONTENT },
    ])
    const { win, sent, loaded } = fakeWindow()
    const service = createModelReuse({ modelsDir: models, appSupport: dir('support'), home: '/home/julia', extra: other, window: () => win })
    const first = service.ask([model()])
    open.answer = (c) => service.answer(c)
    loaded()
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0].models.map(m => m.id)).toEqual(['gemma-4-e4b'])
    // a second model turns up while the dialog is open
    const second = service.ask([{ id: 'qwen3-1.7b', name: 'Qwen3 1.7B', items: [{ file: 'llm/Qwen3-1.7B-Q8_0.gguf', sha256: HASH, bytes: CONTENT.length }] }])
    await vi.waitFor(() => expect(sent[sent.length - 1].models.map(m => m.id)).toEqual(['gemma-4-e4b', 'qwen3-1.7b']))
    service.answer('use')
    expect(await first).toBe('use')
    expect(await second).toBe('use')
  })

  it('asks once for all the models that are on this computer', async () => {
    const { other, models } = withCopy('many', [
      { file: 'gemma-4-E4B_q4_0-it.gguf', content: CONTENT },
      { file: 'Qwen3-1.7B-Q8_0.gguf', content: CONTENT },
    ])
    const { win, sent, loaded } = fakeWindow()
    const service = createModelReuse({ modelsDir: models, appSupport: dir('support'), home: '/home/julia', extra: other, window: () => win })
    const answer = service.ask([
      model(),
      { id: 'qwen3-1.7b', name: 'Qwen3 1.7B', items: [{ file: 'llm/Qwen3-1.7B-Q8_0.gguf', sha256: HASH, bytes: CONTENT.length }] },
    ])
    open.answer = (c) => service.answer(c)
    loaded()
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    // one dialog, with both models in it
    expect(sent[0].models.map(m => m.id).sort()).toEqual(['gemma-4-e4b', 'qwen3-1.7b'])
    service.answer('use')
    expect(await answer).toBe('use')
  })
})
