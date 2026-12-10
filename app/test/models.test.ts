import { afterEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import type { Catalog, Hardware } from '@yogurt/picker'
import catalogJson from '../../catalog/catalog.json'
import { createModelStorage, modelFiles, modelsInUse, type ModelActivity } from '../src/main/models'
import { SetupController, type Installed } from '../src/main/setup'
import { GIGAAM_MODELS } from '../src/main/asr/gigaamModel'
import { fakeDownloadDeps } from '../src/main/fake'
import { createNotesModel } from '../src/main/notes/model'
import { FakeEngine } from '../src/main/notes/fake'

const catalog = catalogJson as Catalog
const roots: string[] = []
const temp = () => { const p = mkdtempSync(join(tmpdir(), 'yogurt-models-')); roots.push(p); return p }
afterEach(() => { roots.splice(0).forEach(p => rmSync(p, { recursive: true, force: true })) })
/** most models have one file; GigaAM has four, and they are one model */
const fileOf = (m: { files: { file: string }[] }) => m.files[0].file
const shaOf = (m: { files: { sha256: string }[] }) => m.files[0].sha256
function rig() {
  const dir = temp()
  const activity: ModelActivity = { inUse: [], downloads: new Map(), busy: false }
  const storage = createModelStorage({ dir, catalog, activity: () => activity })
  const put = (file: string, value: string) => { const path = join(dir, file); mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, value); return path }
  const install = (m = modelFiles(catalog)[0]) => { const file = fileOf(m); put(file, 'model'); put(file + '.ok', shaOf(m)); return { ...m, file, path: join(dir, file) } }
  return { dir, activity, storage, put, install }
}

describe('downloaded models', () => {
  it('lists only installed files and measures real bytes including markers', () => {
    const r = rig(), m = r.install()
    expect(r.storage.list()).toEqual({ models: [{ id: m.id, name: m.name, purpose: 'Transcribes English and 24 other languages.', bytes: 69, inUse: false }], bytes: 69 })
    expect(createModelStorage({ dir: join(r.dir, 'absent'), catalog, activity: () => r.activity }).list()).toEqual({ models: [], bytes: 0 })
  })
  it('groups partial, unverified, obsolete, and nested files into one unfinished row', () => {
    const r = rig(), m = r.install(), other = modelFiles(catalog)[1]
    r.put(m.file + '.part', 'left'); r.put('llm/older/old.gguf', 'old')
    r.put(fileOf(other), 'unverified'); r.put(fileOf(other) + '.ok', 'wrong'); r.put('embed/missing.gguf.ok', 'orphan')
    expect(r.storage.list().models[1]).toMatchObject({ id: 'unfinished', bytes: 28, inUse: false })
    expect(r.storage.list().bytes).toBe(97)
    expect(r.storage.remove('unfinished')).toBe('removed')
    expect(existsSync(m.path)).toBe(true)
    expect(r.storage.list().models).toHaveLength(1)
  })
  it('protects selected, fallback, language detection, embedding and still-loaded notes models', () => {
    const installed: Installed = { asr: 'a', asrMulti: 'b', smallerAsr: ['c'], parakeet: 'd', lid: 'e', llm: 'f', recommendedLlm: 'g', embed: 'h' }
    expect(modelsInUse(installed, 'old')).toEqual(['a', 'b', 'd', 'e', 'c', 'f', 'g', 'h', 'old'])
    expect(modelsInUse(undefined, 'old')).toEqual(['old'])
    const r = rig(), m = r.install()
    expect(r.storage.list().models[0].blocked).toBeUndefined()
    r.activity.inUse = [m.path]
    expect(r.storage.list().models[0]).toMatchObject({ inUse: true, blocked: 'in-use' })
    expect(r.storage.remove(m.id)).toBe('in-use')
    expect(readFileSync(m.path, 'utf8')).toBe('model')
    r.put(m.file + '.part', 'left')
    expect(r.storage.remove('unfinished')).toBe('removed')
    expect(readFileSync(m.path, 'utf8')).toBe('model')
  })
  it('shows downloading bytes and progress, and rechecks after a stale list', () => {
    const r = rig(), m = modelFiles(catalog)[0], path = join(r.dir, fileOf(m))
    r.put(fileOf(m) + '.part', 'half'); r.activity.downloads = new Map([[path, 0.42]])
    expect(r.storage.list().models).toEqual([expect.objectContaining({ id: m.id, bytes: 4, fraction: 0.42, blocked: 'downloading' })])
    expect(r.storage.remove(m.id)).toBe('downloading')
    r.activity.downloads = new Map()
    expect(r.storage.list().models[0].id).toBe('unfinished')
    r.activity.downloads = new Map([[path, 0.5]])
    expect(r.storage.remove('unfinished')).toBe('missing')
    expect(existsSync(path + '.part')).toBe(true)
  })
  it('blocks while setup or switching can load a candidate, then removes inactive models and sidecars', () => {
    const r = rig(), m = r.install(); r.put(m.file + '.tested', 'tested')
    r.activity.busy = true; expect(r.storage.remove(m.id)).toBe('busy')
    r.activity.busy = false; expect(r.storage.remove(m.id)).toBe('removed')
    expect(r.storage.list()).toEqual({ models: [], bytes: 0 })
    expect(existsSync(m.path + '.ok')).toBe(false); expect(existsSync(m.path + '.tested')).toBe(false)
  })
  it('never accepts paths from IPC or follows directory and marker symlinks', () => {
    const r = rig(), outside = temp(); writeFileSync(join(outside, 'keep.gguf'), 'keep')
    symlinkSync(outside, join(r.dir, 'linked'), process.platform === 'win32' ? 'junction' : 'dir')
    const m = modelFiles(catalog)[0]; r.put(fileOf(m), 'model')
    symlinkSync(join(outside, 'keep.gguf'), join(r.dir, fileOf(m) + '.ok'))
    for (const id of ['../keep.gguf', join(outside, 'keep.gguf'), null, {}, 1]) expect(r.storage.remove(id)).toBe('missing')
    expect(r.storage.list().models[0].id).toBe('unfinished')
    expect(r.storage.remove('unfinished')).toBe('removed')
    expect(readFileSync(join(outside, 'keep.gguf'), 'utf8')).toBe('keep')
  })
})

const hardware: Hardware = { os: 'darwin', arch: 'arm64', cpuModel: 'Apple M1 Max', totalRamGB: 32, freeDiskGB: 500, gpu: { kind: 'unified', name: 'Apple M1 Max', vramGB: 24 } }
it('keeps setup downloads protected through verification and selected models protected while idle', async () => {
  const dir = temp(), inner = fakeDownloadDeps({ stepMs: 0 })
  let setup: SetupController, downloads = 0, verifications = 0
  setup = new SetupController({ modelsDir: dir, getHardware: async () => hardware, getCatalog: async () => catalog, sha256Override: 'FAKE',
    download: { ...inner,
      download: async (url, folder, file, progress, signal) => {
        expect(setup.modelActivity().downloads.has(join(folder, file))).toBe(true); downloads++
        return inner.download(url, folder, file, p => { progress(p); expect(setup.modelActivity().downloads.get(join(folder, file))).toBe(p.fraction) }, signal)
      },
      hashFile: async path => { expect(setup.modelActivity().downloads.has(path)).toBe(true); verifications++; return 'FAKE' },
    },
  })
  await setup.start(); await setup.idle()
  expect(downloads).toBeGreaterThanOrEqual(3); expect(verifications).toBe(downloads)
  expect(setup.modelActivity()).toEqual({ downloads: new Map(), speeds: new Map(), cancellable: new Set(), busy: false })
  const storage = createModelStorage({ dir, catalog, sha256Override: 'FAKE', activity: () => ({ ...setup.modelActivity(), inUse: modelsInUse(setup.installed()) }) })
  expect(storage.list().models.every(m => m.inUse && storage.remove(m.id) === 'in-use')).toBe(true)
})
it('protects speech between its background download and speed check finishing', async () => {
  const dir = temp(), turbo = modelFiles(catalog).find(m => m.id === catalog.asr[0].id)!
  mkdirSync(join(dir, 'asr')); writeFileSync(join(dir, fileOf(turbo)), 'model'); writeFileSync(join(dir, fileOf(turbo) + '.ok'), 'FAKE')
  let release!: () => void
  const measure = vi.fn(() => new Promise<number>(r => { release = () => r(0.2) }))
  const setup = new SetupController({ modelsDir: dir, getHardware: async () => hardware, getCatalog: async () => catalog, sha256Override: 'FAKE',
    download: fakeDownloadDeps({ stepMs: 0 }), parakeet: { off: () => null, wantsWhisper: () => false, measure },
  })
  await setup.start()
  try {
    await vi.waitFor(() => expect(measure).toHaveBeenCalled()); expect(setup.modelActivity().busy).toBe(true)
    const storage = createModelStorage({ dir, catalog, sha256Override: 'FAKE', activity: () => ({ ...setup.modelActivity(), inUse: modelsInUse(setup.installed()) }) })
    expect(storage.remove(catalog.parakeet!.id)).toBe('busy')
  } finally { release?.(); await setup.idle() }
  expect(setup.modelActivity().busy).toBe(false)
})
it('protects the old notes file until its engine has released it during a model switch', async () => {
  let path = '/old.gguf'
  const model = createNotesModel({ engine: new FakeEngine(), modelPath: () => path })
  await model.llm(); path = '/new.gguf'
  expect(modelsInUse({ asr: '/speech.bin', recommendedLlm: path }, model.loaded())).toContain('/old.gguf')
  await model.llm()
  expect(modelsInUse({ asr: '/speech.bin', recommendedLlm: path }, model.loaded())).not.toContain('/old.gguf')
})

const speechFiles = modelFiles(catalog)
const speechPath = (id: string) => join('/models', fileOf(speechFiles.find(m => m.id === id)!))
const turbo = speechPath(catalog.asr[0].id)
const small = speechPath(catalog.asr[1].id)
const base = speechPath(catalog.parakeet!.languageId)
const parakeet = speechPath(catalog.parakeet!.id)
const purposeOf = (path: string, installed?: Installed, parakeetOff = false) => modelFiles(catalog, installed, parakeetOff)
  .find(m => join('/models', fileOf(m)) === path)!.purpose

it('explains why Parakeet and the small Whisper are both kept before a larger Whisper arrives', () => {
  const installed = { asr: base, parakeet, lid: base }
  expect(purposeOf(parakeet, installed)).toBe('Transcribes English and 24 other languages.')
  expect(purposeOf(base, installed)).toBe('Detects the language and transcribes when Parakeet can’t.')
})
it('separates language detection, other languages and a smaller speed fallback', () => {
  const installed = { asr: turbo, parakeet, lid: base, smallerAsr: [small, base] }
  expect(purposeOf(base, installed)).toBe('Detects the spoken language for transcription.')
  expect(purposeOf(turbo, installed)).toBe('Transcribes languages Parakeet doesn’t cover and takes over if needed.')
  expect(purposeOf(small, installed)).toBe('Takes over if a larger transcription model is too slow.')
})
it('explains the English and after-meeting language models on a slower computer', () => {
  const installed = { asr: base, asrMulti: small, smallerAsr: [base] }
  expect(purposeOf(base, installed)).toBe('Transcribes English.')
  expect(purposeOf(small, installed)).toBe('Transcribes other languages after the meeting.')
  expect(purposeOf(turbo, installed)).toBe('A transcription model Memuar isn’t using.')
})
it('describes Whisper alone accurately, including deferred transcription and disabled Parakeet', () => {
  expect(purposeOf(turbo)).toBe('Transcribes your meetings.')
  expect(purposeOf(turbo, { asr: turbo })).toBe('Transcribes your meetings.')
  expect(purposeOf(turbo, { asr: turbo, asrAfterMeeting: true })).toBe('Transcribes recordings after the meeting.')
  expect(purposeOf(turbo, { asr: turbo, parakeet, lid: base }, true)).toBe('Transcribes your meetings.')
  expect(purposeOf(base, { asr: turbo, parakeet, lid: base }, true)).toBe('Detects the spoken language for transcription.')
})
it('refreshes speech descriptions when the configured roles change, without changing removal protection', () => {
  const r = rig()
  const main = r.install(speechFiles.find(m => m.id === catalog.asr[0].id))
  const detector = r.install(speechFiles.find(m => m.id === catalog.parakeet!.languageId))
  const pk = r.install(speechFiles[0])
  r.activity.installed = { asr: detector.path, lid: detector.path, parakeet: pk.path }
  r.activity.inUse = modelsInUse(r.activity.installed)
  const purpose = () => r.storage.list().models.find(m => m.id === detector.id)!.purpose
  expect(purpose()).toBe('Detects the language and transcribes when Parakeet can’t.')
  r.activity.installed.asr = main.path
  r.activity.inUse = modelsInUse(r.activity.installed)
  expect(purpose()).toBe('Detects the spoken language for transcription.')
  expect(r.storage.remove(detector.id)).toBe('in-use')
  r.activity.parakeetOff = true
  expect(r.storage.list().models.find(m => m.id === main.id)!.purpose).toBe('Transcribes your meetings.')
})
it('uses the approved summary copy and keeps a single search model and the one voice model the catalog has', async () => {
  const { PARAKEET_LANGUAGES } = await import('../src/main/asr/parakeet')
  expect(PARAKEET_LANGUAGES.en).toBe('english')
  expect(Object.keys(PARAKEET_LANGUAGES)).toHaveLength(25)
  const files = modelFiles(catalog)
  expect(files.filter(m => fileOf(m).startsWith('llm')).every(m => m.purpose === 'Writes summaries and answers questions.')).toBe(true)
  expect(files.filter(m => fileOf(m).startsWith('embed'))).toEqual([expect.objectContaining({ id: catalog.embedding.id, purpose: 'Helps you search across meetings.' })])
  // Parakeet, the search model, and the voice model of Tell speakers apart
  expect(files.filter(m => fileOf(m).startsWith('voices'))).toEqual([expect.objectContaining({ id: catalog.voices!.id, purpose: 'Tells speakers apart after a meeting.' })])
  expect(files).toHaveLength(catalog.asr.length + catalog.models.flatMap(m => m.builds).length + 3)
})

it('lists the voice model of Tell speakers apart by its name, in use while that is switched on and removable once it is off', () => {
  const dir = mkdtempSync(join(tmpdir(), 'yogurt-models-voices-'))
  try {
    const voices = catalog.voices!
    const file = join(dir, 'voices', 'nemo_en_titanet_large.onnx')
    mkdirSync(join(dir, 'voices'), { recursive: true })
    writeFileSync(file, 'made-up weights'); writeFileSync(file + '.ok', voices.sha256)
    expect(modelFiles(catalog).find(m => m.id === voices.id)).toMatchObject({ name: voices.name, purpose: 'Tells speakers apart after a meeting.', files: [expect.objectContaining({ file: join('voices', 'nemo_en_titanet_large.onnx') })] })
    let on = true
    const storage = createModelStorage({ dir, catalog, activity: () => ({ inUse: on ? [file] : [], downloads: new Map(), busy: false }) })
    // never among the "files left by older downloads"
    expect(storage.list().models.map(m => m.id)).toEqual([voices.id])
    expect(storage.list().models[0]).toMatchObject({ inUse: true, blocked: 'in-use' })
    expect(storage.remove(voices.id)).toBe('in-use')
    on = false
    expect(storage.remove(voices.id)).toBe('removed')
    expect(storage.list().models).toEqual([])
    // while it downloads it shows with its progress and can't be removed
    writeFileSync(file + '.part', 'half')
    const fetching = createModelStorage({ dir, catalog, activity: () => ({ inUse: [file], downloads: new Map([[file, 0.5]]), busy: false }) })
    expect(fetching.list().models[0]).toMatchObject({ id: voices.id, fraction: 0.5 })
    expect(fetching.remove(voices.id)).not.toBe('removed')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// Russian: GigaAM is one model of four files, so it is one row in the list
describe('the GigaAM model', () => {
  const gigaam = GIGAAM_MODELS['gigaam-v4-rnnt-punct']
  const gigaamRig = () => {
    const dir = temp()
    const activity: ModelActivity = { inUse: [], downloads: new Map(), busy: false }
    const storage = createModelStorage({ dir, catalog, activity: () => activity, gigaam: () => ({ active: gigaam }) })
    const put = (file: string, value: string) => { const path = join(dir, file); mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, value); return path }
    // the four files, each with its marker
    const install = () => { for (const f of gigaam.files) { put(join('gigaam', gigaam.id, f.name), 'weights'); put(join('gigaam', gigaam.id, f.name) + '.ok', f.sha256) } }
    return { dir, activity, storage, put, install }
  }

  it('is one row with the bytes of all four files, not four rows', () => {
    const r = gigaamRig(); r.install()
    const rows = r.storage.list().models.filter(m => m.id === gigaam.id)
    expect(rows).toHaveLength(1)
    // the four files (7 bytes each) and their four markers (64 bytes each)
    expect(rows[0].bytes).toBe(4 * 7 + 4 * 64)
    expect(rows[0]).toMatchObject({ name: gigaam.name, purpose: 'Transcribes Russian recordings after the meeting.', inUse: false })
    expect(r.storage.list().models.filter(m => m.id.startsWith(gigaam.id))).toHaveLength(1)
  })

  it('is removed as a whole: its four files, their markers and its folder', () => {
    const r = gigaamRig(); r.install()
    expect(r.storage.remove(gigaam.id)).toBe('removed')
    for (const f of gigaam.files) {
      expect(existsSync(join(r.dir, 'gigaam', gigaam.id, f.name))).toBe(false)
      expect(existsSync(join(r.dir, 'gigaam', gigaam.id, f.name) + '.ok')).toBe(false)
    }
    expect(existsSync(join(r.dir, 'gigaam', gigaam.id))).toBe(false)
    expect(r.storage.list().models.filter(m => m.id === gigaam.id)).toEqual([])
  })

  it('shows as one row while it downloads, and a half-downloaded model is one unfinished row', () => {
    const r = gigaamRig()
    const encoder = join(r.dir, 'gigaam', gigaam.id, 'encoder.int8.onnx')
    r.put('gigaam/' + gigaam.id + '/encoder.int8.onnx.part', 'half')
    r.activity.downloads = new Map([[encoder, 0.5]])
    const rows = r.storage.list().models
    expect(rows.filter(m => m.id === gigaam.id)).toHaveLength(1)
    expect(rows[0]).toMatchObject({ id: gigaam.id, fraction: 0.5, blocked: 'downloading' })
    // without the download running, the files that are half there are the unfinished row
    r.activity.downloads = new Map()
    const left = r.storage.list().models
    expect(left.filter(m => m.id === gigaam.id)).toEqual([])
    expect(left.filter(m => m.id === 'unfinished')).toHaveLength(1)
  })

  it('another GigaAM that is still on disk is one row of its own, saying it is not used', () => {
    const dir = temp()
    const other = GIGAAM_MODELS['gigaam-v3-rnnt-punct']
    const activity: ModelActivity = { inUse: [], downloads: new Map(), busy: false }
    const storage = createModelStorage({ dir, catalog, activity: () => activity, gigaam: () => ({ active: gigaam, others: [other] }) })
    for (const f of other.files) {
      const path = join(dir, 'gigaam', other.id, f.name)
      mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, 'weights'); writeFileSync(path + '.ok', f.sha256)
    }
    const rows = storage.list().models.filter(m => m.id === other.id)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ name: other.name, purpose: 'A transcription model Memuar isn’t using.', inUse: false })
  })
})
