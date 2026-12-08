import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { findModelOnDisk, installFoundModel, knownModelFolders, huggingFaceCache } from '../src/main/modelsOnDisk'
import { reuseModel } from '../src/main/modelReuse'

const dir = (name: string) => mkdtempSync(join(tmpdir(), `yogurt-${name}-`))

/** the hash of a file's content, the way the downloader writes it into the .ok marker */
const shaOf = (content: string) => {
  const { createHash } = require('node:crypto') as typeof import('node:crypto')
  return createHash('sha256').update(content).digest('hex')
}

const CONTENT = 'the model file'
const HASH = shaOf(CONTENT)

/**
 * A model with one file, as the catalog names it. The stub file is small, so the size it pins is small too: the
 * search compares sizes first, and the hash decides in the end.
 */
const model = (bytes = CONTENT.length) => ({ name: 'Gemma 4 E4B', files: [{ file: 'llm/gemma-4-E4B_q4_0-it.gguf', sha256: HASH, bytes }] })

describe('the folders Molva looks in', () => {
  it('looks in the other apps’ models folders, the Hugging Face cache and the folder the person chose', () => {
    const folders = knownModelFolders({ appSupport: '/apps/support', home: '/home/julia', extra: '/models/julia' })
    expect(folders).toContain('/apps/support/Yogurt/models')
    expect(folders).toContain('/apps/support/Kefir/models')
    expect(folders).toContain('/home/julia/.cache/huggingface/hub')
    expect(folders).toContain('/models/julia')
  })
  it('takes the Hugging Face cache where Hugging Face is told to keep it', () => {
    expect(huggingFaceCache('/home/julia', {})).toBe('/home/julia/.cache/huggingface/hub')
    expect(huggingFaceCache('/home/julia', { HF_HUB_CACHE: '/elsewhere/hub' })).toBe('/elsewhere/hub')
    expect(huggingFaceCache('/home/julia', { HF_HOME: '/hf' })).toBe('/hf/hub')
  })
})

describe('finding a model on this computer', () => {
  it('finds a copy in another app’s models folder', () => {
    const other = dir('other')
    mkdirSync(join(other, 'llm'), { recursive: true })
    writeFileSync(join(other, 'llm/gemma-4-E4B_q4_0-it.gguf'), CONTENT)
    const found = findModelOnDisk(model(), [other])
    expect(found).toBeDefined()
    expect(found!.files[0].path).toBe(join(other, 'llm/gemma-4-E4B_q4_0-it.gguf'))
    expect(found!.bytes).toBe(CONTENT.length)
  })
  it('finds a copy in the Hugging Face cache, where the file is named by its hash', () => {
    const hub = dir('hub')
    mkdirSync(join(hub, 'blobs'), { recursive: true })
    writeFileSync(join(hub, 'blobs', HASH), CONTENT)
    const found = findModelOnDisk(model(), [hub])
    expect(found).toBeDefined()
    expect(found!.files[0].path).toBe(join(hub, 'blobs', HASH))
  })
  it('finds a copy in the folder the person chose', () => {
    const chosen = dir('chosen')
    writeFileSync(join(chosen, 'gemma-4-E4B_q4_0-it.gguf'), CONTENT)
    const found = findModelOnDisk(model(), [chosen])
    expect(found).toBeDefined()
  })
  it('takes nothing when the file is not there', () => {
    expect(findModelOnDisk(model(), [dir('empty')])).toBeUndefined()
  })
  it('takes nothing when the file is there but of another size', () => {
    // another quantization of the same model: the same name, a lot more bytes
    const other = dir('other-size')
    const m = model(5_150_000_000)
    writeFileSync(join(other, 'gemma-4-E4B_q4_0-it.gguf'), 'x')
    expect(findModelOnDisk(m, [other])).toBeUndefined()
  })
  it('skips a folder that cannot be read, without an error', () => {
    const missing = join(dir('gone'), 'not-there')
    expect(findModelOnDisk(model(), [missing])).toBeUndefined()
  })
  it('does not look in Molva’s own folder (that copy is already in use)', () => {
    const own = dir('own')
    mkdirSync(join(own, 'llm'), { recursive: true })
    writeFileSync(join(own, 'llm/gemma-4-E4B_q4_0-it.gguf'), CONTENT)
    expect(findModelOnDisk(model(), [own], own)).toBeUndefined()
  })
})

describe('using the copy that was found', () => {
  it('copies the file, checks it and marks it the way a downloaded file is marked', async () => {
    const other = dir('other')
    const models = dir('models')
    writeFileSync(join(other, 'gemma-4-E4B_q4_0-it.gguf'), CONTENT)
    const found = findModelOnDisk(model(), [other])!
    const hashFile = vi.fn(async (path: string) => shaOf(readFileSync(path, 'utf8')))
    await expect(installFoundModel(found, models, hashFile)).resolves.toBe(true)
    const target = join(models, 'llm/gemma-4-E4B_q4_0-it.gguf')
    expect(readFileSync(target, 'utf8')).toBe(CONTENT)
    expect(readFileSync(target + '.ok', 'utf8')).toBe(HASH)
    expect(existsSync(target + '.part')).toBe(false)
    // the copy stands on its own: the other app's file is untouched
    expect(readFileSync(join(other, 'gemma-4-E4B_q4_0-it.gguf'), 'utf8')).toBe(CONTENT)
  })
  it('removes a copy whose hash is not the one Molva needs, so the model is downloaded instead', async () => {
    const other = dir('other-bad')
    const models = dir('models-bad')
    writeFileSync(join(other, 'gemma-4-E4B_q4_0-it.gguf'), CONTENT)
    const found = findModelOnDisk(model(), [other])!
    const hashFile = vi.fn(async () => 'a different hash')
    await expect(installFoundModel(found, models, hashFile)).resolves.toBe(false)
    expect(existsSync(join(models, 'llm/gemma-4-E4B_q4_0-it.gguf'))).toBe(false)
    expect(existsSync(join(models, 'llm/gemma-4-E4B_q4_0-it.gguf.ok'))).toBe(false)
  })
})

describe('the question about the models that were found', () => {
  it('uses the copy when the person says so', async () => {
    const other = dir('other-use')
    const models = dir('models-use')
    writeFileSync(join(other, 'gemma-4-E4B_q4_0-it.gguf'), CONTENT)
    const ask = vi.fn(async () => 'use' as const)
    const used = await reuseModel({
      model: model(), modelsDir: models, folders: [other], ask,
      hashFile: async (path) => shaOf(readFileSync(path, 'utf8')),
    })
    expect(ask).toHaveBeenCalled()
    expect(used).toBe(true)
    expect(existsSync(join(models, 'llm/gemma-4-E4B_q4_0-it.gguf.ok'))).toBe(true)
  })
  it('downloads the model when the person says no', async () => {
    const other = dir('other-no')
    const models = dir('models-no')
    writeFileSync(join(other, 'gemma-4-E4B_q4_0-it.gguf'), CONTENT)
    const used = await reuseModel({
      model: model(), modelsDir: models, folders: [other], ask: async () => 'download',
      hashFile: async () => HASH,
    })
    expect(used).toBe(false)
    expect(existsSync(join(models, 'llm/gemma-4-E4B_q4_0-it.gguf'))).toBe(false)
  })
  it('downloads the model when the copy turns out to be another file', async () => {
    const other = dir('other-mismatch')
    const models = dir('models-mismatch')
    writeFileSync(join(other, 'gemma-4-E4B_q4_0-it.gguf'), CONTENT)
    const used = await reuseModel({
      model: model(), modelsDir: models, folders: [other], ask: async () => 'use',
      hashFile: async () => 'a different hash',
    })
    expect(used).toBe(false)
    expect(existsSync(join(models, 'llm/gemma-4-E4B_q4_0-it.gguf'))).toBe(false)
  })
  it('downloads the model when nothing was found, without asking', async () => {
    const models = dir('models-none')
    const ask = vi.fn(async () => 'use' as const)
    const used = await reuseModel({
      model: model(), modelsDir: models, folders: [dir('nothing-here')], ask,
      hashFile: async () => HASH,
    })
    expect(used).toBe(false)
    expect(ask).not.toHaveBeenCalled()
  })
})

describe('the folders Molva never touches', () => {
  it('writes nothing into the folder it found the model in', async () => {
    const other = dir('untouched')
    const models = dir('untouched-models')
    writeFileSync(join(other, 'gemma-4-E4B_q4_0-it.gguf'), CONTENT)
    const before = readFileSync(join(other, 'gemma-4-E4B_q4_0-it.gguf'), 'utf8')
    await reuseModel({
      model: model(), modelsDir: models, folders: [other], ask: async () => 'use',
      hashFile: async (path) => shaOf(readFileSync(path, 'utf8')),
    })
    expect(readFileSync(join(other, 'gemma-4-E4B_q4_0-it.gguf'), 'utf8')).toBe(before)
    expect(existsSync(join(other, 'gemma-4-E4B_q4_0-it.gguf.ok'))).toBe(false)
  })
})
