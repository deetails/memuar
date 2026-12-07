import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { DEFAULT_GIGAAM_MODEL, GIGAAM_MODELS, gigaamModel, urlOf } from '../src/main/asr/gigaamModel'
import type { GigaamModelState } from '../src/main/asr/gigaamModel'
import type { DownloadDeps, Progress } from '../src/main/downloader'

const dirs: string[] = []
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); dirs.splice(0).forEach(dir => rmSync(dir, { recursive: true, force: true })) })
const deferred = () => {
  let resolve!: () => void
  const promise = new Promise<void>(yes => { resolve = yes })
  return { promise, resolve }
}
/** writes all four files of the model, then marks each as verified like the real downloader would end up doing */
function setup(modelId: string = DEFAULT_GIGAAM_MODEL) {
  const dir = mkdtempSync(join(tmpdir(), 'molva-gigaam-model-')); dirs.push(dir)
  const model = GIGAAM_MODELS[modelId as keyof typeof GIGAAM_MODELS]
  const download: DownloadDeps = {
    download: vi.fn(async (_url, folder, file) => {
      mkdirSync(dirname(join(folder, file)), { recursive: true })
      writeFileSync(join(folder, file), `fake ${file}`)
    }),
    freeDiskGB: async () => 500,
    hashFile: vi.fn(async (path: string) => model.files.find(f => path.endsWith(f.name))?.sha256 ?? 'bad'),
  }
  const changes: GigaamModelState[] = []
  const idOf = () => model.id
  return { dir, model, idOf, download, changed: (state: GigaamModelState) => changes.push(state), changes, on: () => true, log: () => {} }
}

it('has pinned urls that are huggingface addresses with the pinned revision, not main', () => {
  for (const model of Object.values(GIGAAM_MODELS)) {
    for (const file of model.files) {
      const url = urlOf(model, file)
      expect(url.startsWith('https://huggingface.co/')).toBe(true)
      expect(url).toContain(`/resolve/${model.revision}/`)
      expect(url).not.toContain('/resolve/main/')
    }
  }
})

it('maps off, waiting for setup, downloading and verified ready, including an existing model', async () => {
  const p = setup(), downloaded = deferred(), hashed = deferred()
  const write = p.download.download
  p.download.download = vi.fn(async (...args: Parameters<DownloadDeps['download']>) => { await downloaded.promise; await write(...args) })
  p.download.hashFile = vi.fn(async (path: string) => {
    await hashed.promise
    return p.model.files.find(f => path.endsWith(f.name))?.sha256 ?? 'missing'
  })
  let on = false, ready = false
  const model = gigaamModel({ ...p, on: () => on, ready: () => ready, modelId: p.idOf })
  expect(model.state()).toEqual({ phase: 'off' })
  await model.ensure(); await model.retry()
  on = true
  expect(model.state()).toEqual({ phase: 'waiting' })
  await model.ensure(); await model.retry()
  expect(p.download.download).not.toHaveBeenCalled()
  ready = true
  const pending = model.ensure()
  expect(model.state()).toEqual({ phase: 'downloading', fraction: 0 })
  downloaded.resolve()
  await vi.waitFor(() => expect(p.download.hashFile).toHaveBeenCalled())
  expect(model.state().phase).toBe('downloading')
  expect(model.paths()).toBeUndefined()
  hashed.resolve(); await pending
  expect(model.state()).toEqual({ phase: 'ready' })
  expect(gigaamModel({ ...p, modelId: p.idOf }).state()).toEqual({ phase: 'ready' })
  on = false
  expect(model.state()).toEqual({ phase: 'off' })
  expect(model.paths()).toBeDefined()
})

it('downloads all four files into the gigaam model folder and reports the summed fraction', async () => {
  const p = setup()
  const fractions: number[] = []
  const model = gigaamModel({ ...p, modelId: p.idOf, changed: (s) => { if (s.phase === 'downloading') fractions.push(s.fraction); p.changed(s) } })
  await model.ensure()
  expect(p.download.download).toHaveBeenCalledTimes(4)
  const folders = vi.mocked(p.download.download).mock.calls.map(call => call[1])
  expect([...new Set(folders)]).toEqual([join(p.dir, 'gigaam')])
  const names = vi.mocked(p.download.download).mock.calls.map(call => call[2])
  expect(names).toEqual(p.model.files.map(f => `${p.model.id}/${f.name}`))
  expect(model.state()).toEqual({ phase: 'ready' })
  expect(model.paths()).toEqual({
    encoder: join(p.dir, 'gigaam', p.model.id, 'encoder.int8.onnx'),
    decoder: join(p.dir, 'gigaam', p.model.id, 'decoder.onnx'),
    joiner: join(p.dir, 'gigaam', p.model.id, 'joiner.onnx'),
    tokens: join(p.dir, 'gigaam', p.model.id, 'tokens.txt'),
  })
  expect(fractions.every(f => f >= 0 && f <= 1)).toBe(true)
})

it('paths stays empty until every file is verified', async () => {
  const p = setup()
  const good = p.download.hashFile
  let badHashes = 0
  p.download.hashFile = vi.fn(async (path: string) => {
    if (path.endsWith('tokens.txt') && badHashes++ < 2) return 'mismatch'
    return good(path)
  })
  const model = gigaamModel({ ...p, modelId: p.idOf, retryMs: [5] })
  await model.ensure()
  expect(p.download.download).toHaveBeenCalledTimes(6)
  expect(p.changes.some(s => s.phase === 'failed')).toBe(true)
  expect(model.state()).toEqual({ phase: 'ready' })
  expect(model.paths()).toBeDefined()
})

it('shows failure on a wrong hash and retries the download', async () => {
  const p = setup()
  const good = p.download.hashFile
  let badHashes = 0
  const failures = deferred()
  p.download.hashFile = vi.fn(async (path: string) => {
    if (path.endsWith('tokens.txt') && badHashes++ < 2) { failures.resolve(); return 'deadbeef' }
    return good(path)
  })
  const model = gigaamModel({ ...p, modelId: p.idOf, retryMs: [5] })
  const pending = model.ensure()
  await failures.promise
  expect(model.paths()).toBeUndefined()
  expect(model.state().phase).not.toBe('ready')
  await vi.waitFor(() => expect(p.changes.some(s => s.phase === 'failed')).toBe(true))
  await pending
  expect(model.state()).toEqual({ phase: 'ready' })
  expect(model.paths()).toBeDefined()
})

it('downloads nothing while the switch is off', async () => {
  const p = setup()
  let on = false
  const model = gigaamModel({ ...p, on: () => on, modelId: p.idOf })
  await model.ensure(); await model.retry()
  expect(p.download.download).not.toHaveBeenCalled()
  expect(p.download.hashFile).not.toHaveBeenCalled()
  expect(model.state()).toEqual({ phase: 'off' })
})

describe('the licence the GigaAM model is under', () => {
  const root = join(__dirname, '../..')
  const licence = readFileSync(join(root, 'app/resources/licenses/gigaam-MIT.txt'), 'utf8')
  it('the licence shipped with the app names GigaAM, the GigaChat Team and the MIT text', () => {
    expect(licence).toMatch(/GigaAM/)
    expect(licence).toMatch(/GigaChat Team/)
    expect(licence).toMatch(/MIT License/)
    expect(licence).toContain('Permission is hereby granted, free of charge')
  })
  it('the third-party notices list it with the other models', () => {
    const notices = readFileSync(join(root, 'THIRD_PARTY_NOTICES.md'), 'utf8')
    expect(notices).toMatch(/GigaAM v3\/v4.*Sber.*MIT/)
    expect(notices).toContain('gigaam-MIT.txt')
  })
})
