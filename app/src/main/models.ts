import type { Catalog } from '@yogurt/picker'
import { lstatSync, readdirSync, readFileSync, rmSync, rmdirSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import type { LocalModel, ModelInventory, RemoveModelResult } from '../shared/models'
import { msg } from '../shared/i18n'
import type { Installed } from './setup'
import { fileNameFor } from './downloader'
import type { GigaamModel } from './asr/gigaamModel'

/** One model: its files (most have one, GigaAM has four), what it is for, and the folder that goes with them. */
type ModelFile = {
  id: string
  name: string
  purpose: string
  files: { file: string; sha256: string }[]
  /** the folder to take away with the last file of this model (GigaAM's own folder) */
  folder?: string
}
export type ModelActivity = { inUse: string[]; downloads: ReadonlyMap<string, number>; busy: boolean; installed?: Installed; parakeetOff?: boolean
  /** how fast each download goes now, in bytes per second */
  speeds?: ReadonlyMap<string, number>
  /** the downloads the person may stop */
  cancellable?: ReadonlySet<string> }

/** The GigaAM models: the one in use, and the others that may still be on disk. */
export type GigaamModels = { active?: GigaamModel; others?: GigaamModel[] }

/**
 * The model of Russian: GigaAM (Settings → Beta). Its four files under gigaam/<modelId>/ are one model, so it is
 * one row in the list, not four. A model that is here but not the one in use says so.
 */
const gigaamRow = (model: GigaamModel, inUse: boolean): ModelFile => ({
  id: model.id,
  name: model.name,
  purpose: inUse ? msg('Transcribes Russian recordings after the meeting.') : msg('A transcription model Memuar isn’t using.'),
  files: model.files.map(f => ({ file: join('gigaam', model.id, f.name), sha256: f.sha256 })),
  folder: join('gigaam', model.id),
})

/** The catalog owns names and files; a new model family only needs an entry here. */
export function modelFiles(catalog: Catalog, installed?: Installed, parakeetOff = false, gigaam?: GigaamModels): ModelFile[] {
  const whisperPurpose = (file: string) => {
    const is = (path?: string) => !!path && basename(path) === file
    if (!installed) return msg('Transcribes your meetings.')
    const parakeet = installed.parakeet && installed.lid && !parakeetOff
    if (parakeet && is(installed.lid)) return is(installed.asr)
      ? msg('Detects the language and transcribes when Parakeet can’t.')
      : msg('Detects the spoken language for transcription.')
    if (is(installed.asrMulti)) return msg('Transcribes other languages after the meeting.')
    if (is(installed.asr)) {
      if (parakeet) return msg('Transcribes languages Parakeet doesn’t cover and takes over if needed.')
      if (installed.asrMulti) return msg('Transcribes English.')
      return installed.asrAfterMeeting ? msg('Transcribes recordings after the meeting.') : msg('Transcribes your meetings.')
    }
    if (is(installed.lid)) return msg('Detects the spoken language for transcription.')
    if (installed.smallerAsr?.some(is)) return msg('Takes over if a larger transcription model is too slow.')
    return msg('A transcription model Memuar isn’t using.')
  }
  const one = (id: string, name: string, purpose: string, file: string, sha256: string): ModelFile => ({ id, name, purpose, files: [{ file, sha256 }] })
  return [
    ...(catalog.parakeet ? [one(catalog.parakeet.id, catalog.parakeet.name, msg('Transcribes English and 24 other languages.'),
      join('asr', fileNameFor(catalog.parakeet.url)), catalog.parakeet.sha256)] : []),
    ...catalog.asr.map(m => one(m.id, m.name, whisperPurpose(fileNameFor(m.url)), join('asr', fileNameFor(m.url)), m.sha256)),
    ...catalog.models.flatMap(m => m.builds.map(b => ({
      id: `${m.id}/${b.quant}`, name: m.builds.length > 1 ? `${m.name} (${b.quant})` : m.name,
      purpose: msg('Writes summaries and answers questions.'), files: [{ file: join('llm', fileNameFor(b.url)), sha256: b.sha256 }],
    }))),
    one(catalog.embedding.id, catalog.embedding.name, msg('Helps you search across meetings.'), join('embed', fileNameFor(catalog.embedding.url)), catalog.embedding.sha256),
    // the voice model of Tell speakers apart (Settings → Beta): there only once that was switched on
    ...(catalog.voices ? [one(catalog.voices.id, catalog.voices.name, msg('Tells speakers apart after a meeting.'),
      join('voices', fileNameFor(catalog.voices.url)), catalog.voices.sha256)] : []),
    // the model of Russian: GigaAM (Settings → Beta): its four files under gigaam/<modelId>/ are one model, so one row.
    // The model in use is the one that transcribes; another one that is still on disk says it isn't used.
    ...(gigaam?.active ? [gigaamRow(gigaam.active, true)] : []),
    ...(gigaam?.others ?? []).map(m => gigaamRow(m, false)),
  ]
}

/** Selected models stay protected while idle too: a recording or queued job can load them at any time. */
export function modelsInUse(installed?: Installed, loadedNotes?: string): string[] {
  if (!installed) return loadedNotes ? [loadedNotes] : []
  return [installed.asr, installed.asrMulti, installed.parakeet, installed.lid, ...(installed.smallerAsr ?? []),
    installed.llm, installed.recommendedLlm, installed.embed, loadedNotes].filter((p): p is string => !!p)
}

type File = { path: string; bytes: number; regular: boolean }
function filesOnDisk(dir: string): File[] {
  try {
    return readdirSync(dir).flatMap(name => {
      const path = join(dir, name)
      try {
        const s = lstatSync(path)
        // Never follow a link, including a link to a folder outside the models directory.
        return s.isDirectory() ? filesOnDisk(path) : [{ path, bytes: s.size, regular: s.isFile() }]
      } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []; throw error }
    })
  } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []; throw error }
}

export function createModelStorage(o: { dir: string; catalog: Catalog; activity(): ModelActivity; sha256Override?: string; gigaam?: () => GigaamModels | undefined }) {
  // the models that may be removed: the catalog's own, plus every GigaAM (the one in use can change at any time)
  const removable = (id: string) => modelFiles(o.catalog, undefined, false, o.gigaam?.()).some(m => m.id === id)
  const inspect = () => {
    const files = new Map(filesOnDisk(resolve(o.dir)).map(f => [f.path, f]))
    const activity = o.activity()
    const inUse = new Set(activity.inUse.map(p => resolve(p)))
    const downloads = new Map([...activity.downloads].map(([p, fraction]) => [resolve(p), fraction]))
    const speeds = new Map([...(activity.speeds ?? [])].map(([p, speed]) => [resolve(p), speed]))
    const cancellable = new Set([...(activity.cancellable ?? [])].map(p => resolve(p)))
    const entries: { row: LocalModel; files: File[]; folder?: string }[] = []
    const add = (model: Pick<LocalModel, 'id' | 'name' | 'purpose'>, owned: File[], using: boolean, fraction?: number, folder?: string, speed?: number) => {
      owned.forEach(f => files.delete(f.path))
      entries.push({ files: owned, folder, row: { id: model.id, name: model.name, purpose: model.purpose, bytes: owned.reduce((n, f) => n + f.bytes, 0), inUse: using,
        ...(fraction !== undefined ? { fraction } : {}),
        ...(speed !== undefined ? { speed } : {}),
        ...(cancellable.size && owned.some(f => cancellable.has(f.path)) ? { cancellable: true } : {}),
        ...(using ? { blocked: 'in-use' as const } : fraction !== undefined ? { blocked: 'downloading' as const } : activity.busy ? { blocked: 'busy' as const } : {}),
      } })
    }
    for (const model of modelFiles(o.catalog, activity.installed, activity.parakeetOff, o.gigaam?.())) {
      const owned: File[] = []
      // A model of several files (GigaAM) is one row: it shows when all of its files are there and checked, or
      // while one of them is on the way, or while the app is using it. A model of one file behaves as before.
      let ready = model.files.length > 0, using = false
      const fractions: number[] = []
      const modelSpeeds: number[] = []
      for (const f of model.files) {
        const path = resolve(o.dir, f.file), marker = files.get(path + '.ok')
        const fraction = downloads.get(path)
        const verified = files.get(path)?.regular && marker?.regular && marker.bytes <= 128
          && readFileSync(marker.path, 'utf8') === (o.sha256Override ?? f.sha256)
        if (!verified) ready = false
        if (fraction !== undefined) fractions.push(fraction)
        const speed = speeds.get(path)
        if (speed !== undefined) modelSpeeds.push(speed)
        if (inUse.has(path)) using = true
        for (const suffix of ['', '.ok', '.tested', ...(fraction !== undefined ? ['.part'] : [])]) {
          const file = files.get(path + suffix)
          if (file) owned.push(file)
        }
      }
      // a model that is only half there is not a row of its own: its files stay in the unfinished row
      if (!ready && fractions.length === 0 && !using) continue
      if (!owned.length && fractions.length === 0) continue
      // One row for the whole model: the bytes of all its files, and the progress of the download as a whole.
      const fraction = fractions.length ? fractions.reduce((n, f) => n + f, 0) / fractions.length : undefined
      const speed = modelSpeeds.length ? modelSpeeds.reduce((n, s) => n + s, 0) / modelSpeeds.length : undefined
      add(model, owned, using, fraction, model.folder, speed)
    }
    if (files.size) {
      const leftovers = [...files.values()]
      const paths = leftovers.map(f => f.path.replace(/\.(part|ok|tested)$/, ''))
      add({ id: 'unfinished', name: '', purpose: msg('Files left by older or unfinished downloads.') }, leftovers, leftovers.some(f => inUse.has(f.path) || inUse.has(f.path.replace(/\.(ok|tested)$/, ''))),
        paths.some(p => downloads.has(p)) ? 0 : undefined)
    }
    return entries
  }
  return {
    list(): ModelInventory {
      const models = inspect().map(e => e.row)
      return { models, bytes: models.reduce((n, m) => n + m.bytes, 0) }
    },
    remove(id: unknown): RemoveModelResult {
      if (typeof id !== 'string' || (id !== 'unfinished' && !removable(id))) return 'missing'
      try {
        // Recheck on main, with no await between the guard and unlinking: loads cannot start in between.
        const entry = inspect().find(e => e.row.id === id)
        if (!entry) return 'missing'
        if (entry.row.blocked) return entry.row.blocked
        // Invalidate verification first if removing a later file fails.
        for (const f of entry.files.sort((a, b) => Number(b.path.endsWith('.ok')) - Number(a.path.endsWith('.ok')))) rmSync(f.path, { force: true })
        // A model with a folder of its own (GigaAM) takes the folder with it, when it is empty afterwards.
        if (entry.folder) {
          try { rmdirSync(resolve(o.dir, entry.folder)) } catch { /* the folder is not empty, or it is gone */ }
        }
        return 'removed'
      } catch (error) { console.warn('could not remove model files', error); return 'failed' }
    },
  }
}
