import { join } from 'node:path'
import { ensureFile, isVerified, type DownloadDeps } from '../downloader'
import type { VoiceModelState } from '../../shared/beta'

export type GigaamModelState = VoiceModelState

/** a failed download is tried again after a minute, five, then every ten (it picks up where it stopped) */
const RETRY_MS = [60_000, 5 * 60_000, 10 * 60_000]

export type GigaamModel = {
  id: string
  name: string
  languages: string[]
  license: 'MIT'
  repo: string
  revision: string
  files: { name: string; sha256: string; bytes: number }[]
}

/** From the ТЗ, section 1: pinned HF repos, revisions and sha256, verified against the sherpa-onnx release archives */
export const GIGAAM_MODELS = {
  'gigaam-v3-rnnt-punct': {
    id: 'gigaam-v3-rnnt-punct',
    name: 'GigaAM v3 RNN-T (ru, punctuation)',
    languages: ['ru'],
    license: 'MIT',
    repo: 'csukuangfj/sherpa-onnx-nemo-transducer-punct-giga-am-v3-russian-2025-12-16',
    revision: 'a6039be7cee829a9044a69ac0ebaf1c191217c97',
    files: [
      { name: 'encoder.int8.onnx', sha256: '369f35a71bf288d3b8e0391fabd8dba5f2314088d440bca474056b7b4b6e66bf', bytes: 224570820 },
      { name: 'decoder.onnx', sha256: '38fc7475443ea2a26f63211ca350f73ac50fff824ab7a3876ee2bd610c53bbc4', bytes: 4600132 },
      { name: 'joiner.onnx', sha256: '602ff7017a93311aad34df1437c8d7f49911353c13d6eae7a6ee7b041339465c', bytes: 2712896 },
      { name: 'tokens.txt', sha256: '39abae20e692998290c574e606f11a9edef2902a1995463fcff63d1490cf22b7', bytes: 13354 },
    ],
  },
  'gigaam-v4-rnnt-punct': {
    id: 'gigaam-v4-rnnt-punct',
    name: 'GigaAM v4 RNN-T (ru+en, punctuation)',
    languages: ['ru', 'en'],
    license: 'MIT',
    repo: 'csukuangfj/sherpa-onnx-nemo-transducer-punct-giga-am-v4-ru-en-2026-11-28',
    revision: '963201ca6ea635f0c37efa8b1d1ab62f9b47cdb1',
    files: [
      { name: 'encoder.int8.onnx', sha256: 'fb46dc31e87e4984dae9a2505dceb2cb9bf7b45dc12992dd09425dc0a773ce9d', bytes: 240077125 },
      { name: 'decoder.onnx', sha256: 'af4b2b18119edd8886f7f1707e425fdf6d33b04fecee10694946c097b75073d2', bytes: 4600143 },
      { name: 'joiner.onnx', sha256: '5dd00da87105cefba92ee239a04d6e1fdb8b22c3e8240223aa435da732828aee', bytes: 2712927 },
      { name: 'tokens.txt', sha256: '4af4f59269ff664ea6a55838b12fa0cb5e07bd5e019202b4d38b3fbc9275e923', bytes: 9982 },
    ],
  },
} satisfies Record<string, GigaamModel>

export type GigaamModelId = keyof typeof GIGAAM_MODELS
export const DEFAULT_GIGAAM_MODEL: GigaamModelId = 'gigaam-v4-rnnt-punct'

/** the whole model's size: its four files together */
export const gigaamModelBytes = (m: GigaamModel): number => m.files.reduce((sum, f) => sum + f.bytes, 0)
/** the size as it is shown to the person, in MB (247 for v4) */
export const gigaamModelSizeMb = (m: GigaamModel): number => Math.round(gigaamModelBytes(m) / 1e6)

export const urlOf = (model: GigaamModel, file: { name: string }) =>
  `https://huggingface.co/${model.repo}/resolve/${model.revision}/${file.name}`

const isGigaamModelId = (id: string): id is GigaamModelId => id in GIGAAM_MODELS

/**
 * The GigaAM models (four files each): fetched in the background once recording works, checked against their pinned
 * sha256. Nothing is fetched while the GigaAM switch is off. `paths()` gives the four file locations only once every
 * file is here and verified.
 */
export function gigaamModel(p: {
  /** the models folder; the files go in its gigaam folder */
  dir: string
  download: DownloadDeps
  /** Russian: GigaAM is on in Settings → Recording & notes */
  on: () => boolean
  /** which model, gigaam-v3-rnnt-punct or gigaam-v4-rnnt-punct */
  modelId: () => string
  /** recording is set up, so background downloads may start */
  ready?: () => boolean
  changed?: (state: GigaamModelState) => void
  retryMs?: number[]
  log?: (msg: string) => void
  /**
   * The model may already be on this computer (another app's folder, the Hugging Face cache, a folder the person
   * chose): asked about before it is downloaded again. It puts the copy in Molva's own folder and returns true.
   */
  reuse?: (item: { file: string; sha256: string; bytes: number }) => Promise<boolean>
}) {
  const log = p.log ?? ((s: string) => console.info(s))
  const dir = join(p.dir, 'gigaam')
  const model = (): GigaamModel => {
    const id = p.modelId()
    return isGigaamModelId(id) ? GIGAAM_MODELS[id] : GIGAAM_MODELS[DEFAULT_GIGAAM_MODEL]
  }
  const paths = () => {
    const m = model()
    if (!m.files.every((f) => isVerified(dir, `${m.id}/${f.name}`, f.sha256))) return undefined
    return {
      encoder: join(dir, m.id, 'encoder.int8.onnx'),
      decoder: join(dir, m.id, 'decoder.onnx'),
      joiner: join(dir, m.id, 'joiner.onnx'),
      tokens: join(dir, m.id, 'tokens.txt'),
    }
  }
  let fetching: Promise<void> | undefined
  let current: GigaamModelState = { phase: 'waiting' }
  let wake: (() => void) | undefined
  const state = (): GigaamModelState => (!p.on() ? { phase: 'off' } : paths() ? { phase: 'ready' } : current)
  const set = (next: GigaamModelState) => { current = next; p.changed?.(state()) }
  return {
    state,
    /** where the model folder is, here or not (the Models list in Settings counts it and its download) */
    dir,
    /** where the model is, once all four files are downloaded and checked */
    paths,
    /** downloads them unless they are here, off, or already on the way; resolves when they are in (or there is nothing to do) */
    ensure(): Promise<void> {
      const m = model()
      if (!p.on() || p.ready?.() === false || paths()) return Promise.resolve()
      return fetching ??= (async () => {
        const waits = p.retryMs ?? RETRY_MS
        const bytes = gigaamModelBytes(m)
        log(`gigaam: downloading the model ${m.id} (${gigaamModelSizeMb(m)} MB)`)
        for (let i = 0; ; i++) {
          set({ phase: 'downloading', fraction: 0 })
          let done = 0
          let reported = Date.now()
          try {
            for (const f of m.files) {
              // A copy of this file may already be on this computer: it is asked about first, so the same file is
              // not downloaded a second time.
              const reused = await p.reuse?.({ file: `gigaam/${m.id}/${f.name}`, sha256: f.sha256, bytes: f.bytes }).catch((err) => {
                console.warn('the model on this computer could not be used; it is downloaded instead', err)
                return false
              })
              if (reused) { done += f.bytes; continue }
              await ensureFile({ url: urlOf(m, f), sha256: f.sha256, sizeGB: f.bytes / 1e9, dir, fileName: `${m.id}/${f.name}`,
                onProgress: ({ fraction }) => {
                  current = { phase: 'downloading', fraction: Math.min(1, (done + fraction * f.bytes) / bytes) }
                  if (Date.now() - reported >= 350) { reported = Date.now(); p.changed?.(state()) }
                } }, p.download)
              done += f.bytes
            }
            set({ phase: 'ready' })
            log(`gigaam: the model ${m.id} is in`); return
          } catch (err) {
            console.warn(`the model ${m.id} did not download yet, trying again`, err)
          }
          // Set the wake-up before publishing failure so an immediate retry cannot be lost.
          await new Promise<void>((resolve) => {
            const timer = setTimeout(() => { wake = undefined; resolve() }, waits[Math.min(i, waits.length - 1)])
            wake = () => { clearTimeout(timer); wake = undefined; resolve() }
            set({ phase: 'failed' })
          })
          if (!p.on() || p.ready?.() === false) return
        }
      })().finally(() => { fetching = undefined })
    },
    /** retry now, reusing the same download and its partial files */
    retry(): Promise<void> {
      if (!p.on() || p.ready?.() === false) return Promise.resolve()
      wake?.()
      return this.ensure()
    },
  }
}
