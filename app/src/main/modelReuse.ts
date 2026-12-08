import { ipcMain, type BrowserWindow } from 'electron'
import { homedir } from 'node:os'
import { join, relative } from 'node:path'
import type { FoundModels, FoundOnDisk, ReuseChoice } from '../shared/models'
import { findModelOnDisk, huggingFaceCache, installFoundModel, knownModelFolders, type FoundModel, type ReuseModel } from './modelsOnDisk'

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
  /** waits for a window to open (the app may live in the menu bar); the window itself when there is one */
  waitForWindow?(): Promise<BrowserWindow | undefined>
  /** tests: the answer instead of a person */
  answer?(found: FoundModels): Promise<ReuseChoice>
}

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

/** what the person sees: the model, where it was found and how big it is */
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
 * Looks for a model on this computer and, when it is there, asks the person whether to use that copy instead of
 * downloading it again. Returns true when the model was put in Molva's own folder from the copy that was found.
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
  const choice = await o.ask()
  if (choice !== 'use') return false
  return installFoundModel(found, o.modelsDir, o.hashFile)
}

/**
 * Looks for a model on this computer and, when it is there, asks the person whether to use that copy instead of
 * downloading it again. The answer comes from the window (the dialog) or from the test.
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
  return {
    folders,
    found,
    /** asks the person about the models found on this computer; 'download' when there are none */
    async ask(list: { id: string; name: string; items: ReuseItem[] }[]): Promise<ReuseChoice> {
      const foundModels = found(list)
      if (!foundModels.models.length) return 'download'
      if (d.answer) return d.answer(foundModels)
      // The app may live in the menu bar with no window; the question waits until one opens.
      const win = await d.waitForWindow?.() ?? d.window()
      if (!win || win.isDestroyed()) return 'download'
      // The question waits for an answer; a window that goes away means "download it".
      return new Promise<ReuseChoice>((resolve) => {
        let done = false
        const finish = (choice: ReuseChoice) => { if (!done) { done = true; ipcMain.removeListener('models:reuse-answer', onAnswer); resolve(choice) } }
        const onAnswer = (_e: unknown, answer: unknown) => finish(answer === 'use' ? 'use' : 'download')
        ipcMain.once('models:reuse-answer', onAnswer)
        win.webContents.send('models:found', foundModels)
        win.once('closed', () => finish('download'))
      })
    },
  }
}

export { findModelOnDisk, huggingFaceCache, knownModelFolders } from './modelsOnDisk'
export type { FoundModel, ReuseModel } from './modelsOnDisk'
