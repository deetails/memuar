import { app, type BrowserWindow } from 'electron'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, relative } from 'node:path'
import type { FoundModels, FoundOnDisk, ReuseChoice, ReuseSource } from '../shared/models'
import { findModelOnDisk, huggingFaceCache, installFoundModel, knownModelFolders, type FoundModel, type ReuseModel } from './modelsOnDisk'
import type { ReuseCandidate } from './setup'

/**
 * Models that are already on this computer. The same files are often in another app's models folder, in the Hugging
 * Face cache, or in a folder the person pointed at, so Molva looks there before it downloads anything. The files are
 * only read and copied into Molva's own folder (a clone where the disk allows it); nothing is linked or moved, so
 * removing the other app leaves Molva's models alone.
 */

/** One file of a model: where it goes inside the models folder, the hash it must have and how big it is */
export type ReuseItem = { /** the path inside the models folder, like 'llm/gemma.gguf' or 'gigaam/v3/encoder.int8.onnx' */ file: string; sha256: string; bytes: number }

export type ReuseDeps = {
  /** Molva's own models folder: where a found copy is put */ modelsDir: string
  /** the profile folder (~/Library/Application Support/Molva): the other apps' models folders are beside it */
  appSupport: string
  /** the person's home folder: the Hugging Face cache is in it */
  home?: string
  /** the folder the person chose in Settings → Models, where Molva looks too */
  extra?: string
  /** the window that shows the question */
  window(): BrowserWindow | undefined
  /**
   * Waits for a window to open: the app may live in the menu bar with no window at all. The window itself when there
   * is one already (activate does not fire on a normal launch, when the window is created at startup).
   */
  waitForWindow?(): Promise<BrowserWindow | undefined>
  /** tests: the answer instead of a person */
  answer?(found: FoundModels): Promise<ReuseChoice>
  /** how a file's hash is read (the downloader's own); used when a found copy is checked */
  hashFile?(path: string): Promise<string>
}

/**
 * How long the question waits before Molva gives up on it and downloads the model instead. It covers the whole wait:
 * for a window to open, for the page to load, and for the answer itself, so a download never stands still for ever.
 */
const QUESTION_TIMEOUT_MS = 10 * 60 * 1000

/** the folders Molva looks in, besides its own: the other apps' models, the Hugging Face cache, and the chosen folder */
export function foldersFor(d: { appSupport: string; home?: string; extra?: string }): string[] {
  const home = d.home ?? homedir()
  return knownModelFolders({ appSupport: d.appSupport, home, hubCache: huggingFaceCache(home), ...(d.extra ? { extra: d.extra } : {}) })
}

/** one model as a person knows it: its name and the files it is made of */
export const asReuseModel = (name: string, items: ReuseItem[]): ReuseModel => ({
  name,
  files: items.map(i => ({ file: i.file, sha256: i.sha256, bytes: i.bytes })),
})

/** what the person sees: the model, where it came from and how big it is */
export const asFound = (model: FoundModel, id: string, home: string): FoundOnDisk => ({
  id,
  name: model.name,
  source: sourceName(model.files[0]?.source ?? '', home),
  bytes: model.bytes,
})

/** where a file came from, as the person sees it: the name of the place, not the whole path */
export const sourceName = (path: string, home: string): string => {
  if (!path) return ''
  const rel = relative(home, path)
  return rel.startsWith('..') ? path : `~/${rel}`
}

/** a model whose every file is on this computer, with the place each file came from */
export function findIn(folders: string[], model: ReuseModel, modelsDir: string): FoundModel | undefined {
  return findModelOnDisk(model, folders, modelsDir)
}

/**
 * Puts a model that was found on this computer into Molva's own folder, so the download can be skipped. The files are
 * copied (a clone where the disk allows it), checked against the hashes the manifest pins, and marked the way a
 * downloaded file is marked. A copy whose hash doesn't match is removed, and the model is downloaded instead.
 */
export async function installFound(model: FoundModel, modelsDir: string, hashFile: (path: string) => Promise<string>): Promise<boolean> {
  return installFoundModel(model, modelsDir, hashFile)
}

/**
 * One pending question across the whole app: several models found at once show in one dialog instead of a queue of
 * dialogs. All callers waiting on `ask()` get the same answer.
 *
 * Dismissing the dialog (clicking away, Escape, blur, a move to another monitor, a renderer reload) does NOT answer
 * it: only a button, the 10-minute timer, or the app window closing settles it, so the question stays pending until
 * an answer actually comes.
 */
let pending: {
  /** the models found so far, deduped by id */ models: FoundOnDisk[]
  /** every waiter waiting on an answer */ waiters: ((choice: ReuseChoice, source: ReuseSource) => void)[]
  /** whether the question was already sent to the loaded page */ sent: boolean
  /** the timer that turns the question into 'download' after 10 minutes */ timer: ReturnType<typeof setTimeout> | undefined
} | undefined
/** the files that were put in Molva's own folder from this computer, so they are not downloaded again */
const takenFiles = new Set<string>()

/**
 * Logs what Molva does with models it finds on this computer, to `main.log`: when it finds one, when it asks, which
 * answer it gets and how it ends (cloned, ordinary copy, hash mismatch, download).
 */
function log(...args: unknown[]) { console.info('MODELS', ...args) }

/** Resolves every waiter with the choice and clears the question. */
function settle(choice: ReuseChoice, source: ReuseSource, why: string) {
  const question = pending
  if (!question) return
  pending = undefined
  if (question.timer) clearTimeout(question.timer)
  log('answer', choice, source, why, question.models.map(m => `${m.name}(${m.id})`).join(','))
  for (const w of question.waiters) w(choice, source)
}

/** waits until the renderer page is finished loading: `isLoading()` is false when `did-finish-load` already fired */
function whenLoaded(win: BrowserWindow): Promise<void> {
  if (!win.webContents.isLoading()) return Promise.resolve()
  return new Promise(resolve => win.webContents.once('did-finish-load', resolve))
}

/**
 * Looks for models on this computer and, when it finds any, asks the person whether to use those copies instead of
 * downloading again. Returns true when the model was put in Molva's own folder from the copy that was found.
 */
export async function reuseModel(o: {
  model: ReuseModel
  modelsDir: string
  folders: string[]
  ask(): Promise<ReuseChoice>
  hashFile(path: string): Promise<string>
}): Promise<boolean> {
  const found = findModelOnDisk(o.model, o.folders, o.modelsDir)
  if (!found) return false
  log('found', found.name, 'in', found.files.map(f => f.source).join(','))
  const choice = await o.ask()
  if (choice !== 'use') {
    log('download', found.name, 'button', 'person said no')
    return false
  }
  const ok = await installFoundModel(found, o.modelsDir, o.hashFile)
  log(ok ? 'used' : 'download', found.name, 'button', ok ? 'clone-or-copy ok' : 'hash mismatch')
  return ok
}

/**
 * Answers the question: only the two buttons (or the test) settle it. Dismissal of the dialog and renderer reloads do
 * nothing, so the question stays pending.
 */
const answerWith = (choice: ReuseChoice, source: ReuseSource) => settle(choice, source, source === 'timeout' ? 'timed out' : 'person answered')

/**
 * Looks for models on this computer and, when it finds any, asks the person whether to use those copies instead of
 * downloading again. The answer comes from the window (the dialog) or from the test.
 */
export function createModelReuse(d: ReuseDeps) {
  const home = d.home ?? homedir()
  const folders = () => foldersFor({ appSupport: d.appSupport, home, ...(d.extra ? { extra: d.extra } : {}) })
  /** the models found on this computer, as the person sees them */
  const found = (list: { id: string; name: string; items: ReuseItem[] }[]): FoundModels => {
    const models: FoundOnDisk[] = []
    for (const entry of list) {
      const model = findIn(folders(), asReuseModel(entry.name, entry.items), d.modelsDir)
      if (model) models.push(asFound(model, entry.id, home))
    }
    return { models, ...(d.extra ? { folder: d.extra } : {}) }
  }
  /** the current pending question, if one is waiting for an answer */
  const take = (): FoundModels | undefined => pending ? { models: pending.models } : undefined
  /**
   * Puts a model that is on this computer into Molva's folder, without asking (the Settings → Models fallback). The
   * manifest's hash is checked, so a file of another size or another model is never used.
   */
  const use = async (list: { id: string; name: string; items: ReuseItem[] }[], id: string, hashFile: (path: string) => Promise<string>): Promise<boolean> => {
    const entry = list.find(m => m.id === id)
    if (!entry) { log('use from disk: model not in catalog', id); return false }
    const model = findIn(folders(), asReuseModel(entry.name, entry.items), d.modelsDir)
    if (!model) { log('use from disk: not found', entry.name); return false }
    const ok = await installFoundModel(model, d.modelsDir, hashFile)
    log('use from disk', ok ? 'used' : 'hash mismatch', entry.name)
    return ok
  }
  /**
   * Sends the pending question to the renderer: once the page has loaded, and again when another model turns up
   * while the question is open, so one dialog holds all of them.
   */
  /**
   * Asks the person about the models found on this computer, in one question for all of them. 'download' when there
   * is nothing to ask about.
   */
  const ask = async (list: { id: string; name: string; items: ReuseItem[] }[]): Promise<ReuseChoice> => {
    const question = pending ? pending : undefined
    const models = found(list).models.filter(m => !question?.models.some(existing => existing.id === m.id))
    if (!models.length) {
      if (question) return new Promise<ReuseChoice>(resolve => { question.waiters.push((choice) => resolve(choice)) })
      log('nothing found')
      return 'download'
    }
    const isNew = !pending
    if (!pending) {
      pending = { models: [...models], waiters: [], sent: false,
        timer: setTimeout(() => answerWith('download', 'timeout'), QUESTION_TIMEOUT_MS) }
    } else {
      pending.models.push(...models)
    }
    // test hook: wait for the answer from the test, and settle the pending question like a person answering
    if (d.answer) {
      const choice = await d.answer(found(list))
      answerWith(choice, 'button')
      return choice
    }
    // send once the page has loaded; if the app lives in the menu bar, wait for a window first
    if (isNew) void send()
    else if (pending.sent) {
      // the dialog is already open: show the model that turned up in it
      const win = d.window()
      if (win && !win.isDestroyed()) win.webContents.send('models:found', { models: pending.models })
    }
    return new Promise<ReuseChoice>(resolve => { pending!.waiters.push((choice) => resolve(choice)) })
  }
  const send = async () => {
    // the app may live in the menu bar with no window: the question waits until one opens
    const win = await d.waitForWindow?.() ?? d.window()
    if (!win || win.isDestroyed() || !pending) return
    await whenLoaded(win)
    if (!pending || win.isDestroyed()) return
    pending.sent = true
    win.webContents.send('models:found', { models: pending.models })
    log('ask', pending.models.map(m => `${m.name}(${m.source})`).join(','))
  }
  return {
    folders,
    found,
    take,
    use,
    /** looks for these models on this computer and asks about them in one question; the ones the person wants are put in Molva's own folder */
    async prepare(candidates: ReuseCandidate[]): Promise<void> {
      const list = candidates.map(({ id, name, ...item }) => ({ id, name, items: [item] }))
      const filesOf = (id: string) => list.find(e => e.id === id)?.items.map(i => i.file) ?? []
      const models = found(list).models.filter(m => !filesOf(m.id).some(f => takenFiles.has(f)))
      if (!models.length) { log('nothing found'); return }
      const choice = await ask(models.map(m => ({ id: m.id, name: m.name, items: list.find(e => e.id === m.id)!.items })))
      if (choice !== 'use') return
      const hash = d.hashFile ?? (async (path: string) => createHash('sha256').update(await readFile(path)).digest('hex'))
      for (const m of models) {
        const ok = await use(list, m.id, hash)
        if (ok) { for (const f of filesOf(m.id)) takenFiles.add(f) }
      }
    },
    /** true when this file came from this computer instead of being downloaded */
    taken(file: string): boolean { return takenFiles.has(file) },
    /** asks the person about the models found on this computer; 'download' when there are none */
    ask,
    /** the person's answer: 'use' or 'download', from a dialog button */
    answer(choice: ReuseChoice) { answerWith(choice, 'button') },
  }
}

export { findModelOnDisk, huggingFaceCache, knownModelFolders } from './modelsOnDisk'
export type { FoundModel, ReuseModel } from './modelsOnDisk'
