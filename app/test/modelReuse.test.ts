import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { createModelReuse, foldersFor, sourceName } from '../src/main/modelReuse'
import { GIGAAM_MODELS, gigaamModel } from '../src/main/asr/gigaamModel'
import type { FoundModels } from '../src/shared/models'
import { createHash } from 'node:crypto'

const dir = (name: string) => mkdtempSync(join(tmpdir(), `yogurt-reuse-${name}-`))
const shaOf = (content: string) => createHash('sha256').update(content).digest('hex')

describe('the folders Molva looks in', () => {
  it('looks in the other apps’ folders, the Hugging Face cache and the folder the person chose', () => {
    const folders = foldersFor({ appSupport: '/apps/support', home: '/home/julia', extra: '/models/julia' })
    expect(folders).toContain('/apps/support/Yogurt/models')
    expect(folders).toContain('/home/julia/.cache/huggingface/hub')
    expect(folders).toContain('/models/julia')
  })
  it('names a place the way the person reads it', () => {
    expect(sourceName('/home/julia/.cache/huggingface/hub', '/home/julia')).toBe('~/.cache/huggingface/hub')
    expect(sourceName('/elsewhere/models', '/home/julia')).toBe('/elsewhere/models')
  })
})

describe('the question about the models on this computer', () => {
  it('reuses files from flat setup candidates without catalog rows or items', async () => {
    const other = dir('setup-source')
    const modelsDir = dir('setup-target')
    const content = 'existing setup model'
    const sha256 = shaOf(content)
    const candidate = { id: 'gemma/q4', name: 'Gemma', file: 'llm/gemma.gguf', sha256, bytes: content.length }
    writeFileSync(join(other, 'gemma.gguf'), content)
    const answer = vi.fn(async (_found: FoundModels) => 'use' as const)
    const service = createModelReuse({ modelsDir, appSupport: dir('setup-support'), home: dir('setup-home'), extra: other, window: () => undefined, answer })
    await service.prepare([candidate])
    expect(answer).toHaveBeenCalledOnce()
    expect(readFileSync(join(modelsDir, candidate.file), 'utf8')).toBe(content)
    expect(service.taken(candidate.file)).toBe(true)
  })

  it('asks the person, with the model, where it came from and how big it is', async () => {
    const other = dir('ask')
    const content = 'the model'
    const sha = shaOf(content)
    writeFileSync(join(other, 'gemma-4-E4B_q4_0-it.gguf'), content)
    const answer = vi.fn(async (_found: FoundModels) => 'use' as const)
    const service = createModelReuse({
      modelsDir: dir('ask-models'), appSupport: dir('ask-support'), home: '/home/julia',
      extra: other, window: () => undefined, answer,
    })
    const choice = await service.ask([{ id: 'gemma-4-e4b', name: 'Gemma 4 E4B', items: [{ file: 'llm/gemma-4-E4B_q4_0-it.gguf', sha256: sha, bytes: content.length }] }])
    expect(choice).toBe('use')
    expect(answer).toHaveBeenCalled()
    const asked = answer.mock.calls[0][0]
    expect(asked.models[0].name).toBe('Gemma 4 E4B')
    expect(asked.models[0].source).toBe(other)
    expect(asked.models[0].bytes).toBe(content.length)
  })
  it('does not ask when there is no model on this computer', async () => {
    const answer = vi.fn(async (_found: FoundModels) => 'use' as const)
    const service = createModelReuse({
      modelsDir: dir('none-models'), appSupport: dir('none-support'), home: '/home/julia',
      extra: dir('none-extra'), window: () => undefined, answer,
    })
    const choice = await service.ask([{ id: 'gemma-4-e4b', name: 'Gemma 4 E4B', items: [{ file: 'llm/gemma-4-E4B_q4_0-it.gguf', sha256: 'x', bytes: 10 }] }])
    expect(choice).toBe('download')
    expect(answer).not.toHaveBeenCalled()
  })
})

describe('GigaAM', () => {
  it('uses a copy of the model that is already on this computer', async () => {
    const models = dir('gigaam-models')
    const model = GIGAAM_MODELS['gigaam-v4-rnnt-punct']
    // the encoder is already on this computer; the other three files are downloaded
    const reuse = vi.fn(async (item: { file: string; sha256: string; bytes: number }) => {
      if (!item.file.endsWith('encoder.int8.onnx')) return false
      const target = join(models, item.file)
      mkdirSync(join(target, '..'), { recursive: true })
      writeFileSync(target, 'the encoder')
      writeFileSync(target + '.ok', item.sha256)
      return true
    })
    const downloaded: string[] = []
    const gigaam = gigaamModel({
      dir: models,
      download: {
        download: vi.fn(async (_url, dir, fileName, onProgress) => {
          downloaded.push(fileName)
          onProgress({ fraction: 1, etaSec: 0 })
          mkdirSync(join(dir, fileName, '..'), { recursive: true })
          writeFileSync(join(dir, fileName), 'downloaded')
        }),
        // the marker carries the pinned hash, so the file counts as checked (the stub's own bytes are not the real ones)
        hashFile: vi.fn(async (path: string) => model.files.find(f => path.endsWith(f.name))?.sha256 ?? 'bad'),
        freeDiskGB: vi.fn(async () => 100),
      },
      on: () => true, modelId: () => 'gigaam-v4-rnnt-punct', reuse,
    })
    await gigaam.ensure()
    // the file that was found is in place, the others were downloaded
    expect(reuse).toHaveBeenCalled()
    expect(existsSync(join(models, 'gigaam', 'gigaam-v4-rnnt-punct', 'encoder.int8.onnx'))).toBe(true)
    expect(downloaded).not.toContain('gigaam-v4-rnnt-punct/encoder.int8.onnx')
    expect(downloaded).toHaveLength(model.files.length - 1)
  })
})
