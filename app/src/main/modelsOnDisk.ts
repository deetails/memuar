import { constants, mkdirSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync, type Dirent, type Stats } from 'node:fs'
import { copyFile } from 'node:fs/promises'
import { basename, dirname, join, resolve, sep } from 'node:path'

/**
 * Models that are already on this computer. Molva's own downloads go to its models folder, but the same files are
 * often in another app's folder (the older Yogurt), in the Hugging Face cache, or in a folder the person pointed at.
 * Those files are only read: they are copied into Molva's own folder (a clone where the disk allows it), never linked
 * and never moved, so removing the other app leaves Molva's models alone.
 */

/** One file of a model: where it goes inside the models folder and the hash the manifest pins */
export type ModelFile = { file: string; sha256: string; bytes: number }

/** A model as the person knows it: a name and the files it is made of */
export type ReuseModel = { name: string; files: ModelFile[] }

/** Where one file of a model was found */
export type FoundFile = { file: string; path: string; source: string; bytes: number }

/** A model whose files were all found on this computer */
export type FoundModel = { name: string; files: FoundFile[]; hashes: Record<string, string>; bytes: number }

/** What the person said about a model found on disk */
export type ReuseChoice = 'use' | 'download'

/** how deep and how wide the search goes: the Hugging Face cache can hold many files */
const MAX_DEPTH = 8
const MAX_FILES = 50_000

/** the folders Molva looks in, besides the one the person picked */
export function knownModelFolders(o: { appSupport: string; home: string; hubCache?: string; extra?: string }): string[] {
  const folders = [
    // the other apps' models, in the same shape as Molva's own (beside it in Application Support)
    join(o.appSupport, 'Yogurt', 'models'),
    join(o.appSupport, 'Kefir', 'models'),
    join(o.appSupport, 'Molva', 'models'),
    // the Hugging Face cache: its snapshots hold the files, its blobs the same content
    o.hubCache ?? join(o.home, '.cache', 'huggingface', 'hub'),
  ]
  if (o.extra) folders.push(o.extra)
  return folders
}

/** the Hugging Face cache folder, as the tools of Hugging Face are told to use it */
export function huggingFaceCache(home: string, env: NodeJS.ProcessEnv = process.env): string {
  if (env.HF_HUB_CACHE) return env.HF_HUB_CACHE
  if (env.HF_HOME) return join(env.HF_HOME, 'hub')
  return join(home, '.cache', 'huggingface', 'hub')
}

/**
 * a file of about the right size. The catalog rounds its sizes (5.15 GB for a 5 154 941 280-byte file), so the
 * difference allowed grows with the size: a tenth of a percent, and at least a megabyte. The hash is what decides
 * in the end; this only keeps the obviously different files (another quantization) out.
 */
const sizeFits = (size: number, bytes: number) => Number.isFinite(bytes) && bytes > 0
  && Math.abs(size - bytes) <= Math.max(bytes * 0.001, 1_000_000)

/** every file under a folder; a folder that leads back to one already seen is not entered again */
function walk(root: string, onFile: (path: string, size: number) => void) {
  const seen = new Set<string>()
  let visited = 0
  const stack: { dir: string; depth: number }[] = [{ dir: root, depth: 0 }]
  while (stack.length && visited < MAX_FILES) {
    const { dir, depth } = stack.pop()!
    let entries: Dirent[]
    try { entries = readdirSync(dir, { withFileTypes: true }) } catch { continue }
    for (const entry of entries) {
      if (visited++ >= MAX_FILES) return
      const path = join(dir, entry.name)
      let stat: Stats
      try { stat = statSync(path) } catch { continue }
      if (stat.isDirectory()) {
        if (depth >= MAX_DEPTH) continue
        let real = path
        try { real = realpathSync(path) } catch { continue }
        if (seen.has(real)) continue
        seen.add(real)
        stack.push({ dir: path, depth: depth + 1 })
        continue
      }
      if (!stat.isFile()) continue
      onFile(path, stat.size)
    }
  }
}

/** copies of one file on this computer: in the same place as in Molva's folder, or anywhere with the same name */
function findFile(file: ModelFile, folders: string[], skip: string): FoundFile[] {
  const name = basename(file.file)
  const found: FoundFile[] = []
  // Molva's own folder is not looked in: the copy there is already the one in use
  const inside = (path: string) => !!skip && (resolve(path) === resolve(skip) || resolve(path).startsWith(resolve(skip) + sep))
  const take = (path: string, size: number, source: string) => {
    if (found.length >= 8) return
    if (inside(path)) return
    if (!sizeFits(size, file.bytes)) return
    if (!found.some(f => f.path === path)) found.push({ file: file.file, path, source, bytes: size })
  }
  for (const folder of folders) {
    // the same relative place first: the other app's folder has the same shape
    const direct = join(folder, file.file)
    try { const stat = statSync(direct); if (stat.isFile()) take(direct, stat.size, folder) } catch { /* not there */ }
    // and anywhere else in it: a blob named by its hash, a snapshot of a Hugging Face repo, a folder the person chose
    walk(folder, (path, size) => {
      const base = basename(path)
      if (base !== name && base !== file.sha256) return
      take(path, size, folder)
    })
  }
  return found
}

/** a model whose every file is on this computer; nothing when one of them is missing */
export function findModelOnDisk(model: ReuseModel, folders: string[], skip = ''): FoundModel | undefined {
  const perFile = model.files.map(file => findFile(file, folders, skip))
  if (!perFile.length || perFile.some(candidates => !candidates.length)) return undefined
  const files = perFile.map(candidates => candidates[0])
  const hashes = Object.fromEntries(model.files.map(f => [f.file, f.sha256]))
  return { name: model.name, files, hashes, bytes: files.reduce((n, f) => n + f.bytes, 0) }
}

/** a copy of the file, made as a clone where the disk allows it (APFS): no space is spent and the two stay apart */
async function cloneFile(from: string, to: string) {
  try {
    await copyFile(from, to, constants.COPYFILE_FICLONE)
  } catch {
    // the disk doesn't clone (or the clone failed): an ordinary copy still works
    await copyFile(from, to)
  }
}
/**
 * Puts the model Molva found on this computer into Molva's own folder: the files are copied, checked against the
 * hashes the manifest pins, and marked the way a downloaded file is marked. A copy whose hash doesn't match is
 * removed, and the model is downloaded instead.
 */
export async function installFoundModel(found: FoundModel, modelsDir: string, hashFile: (path: string) => Promise<string>): Promise<boolean> {
  const written: string[] = []
  const remove = () => { for (const path of written.splice(0)) rmSync(path, { force: true }) }
  for (const file of found.files) {
    const target = join(modelsDir, file.file)
    const expected = found.hashes[file.file]
    if (!expected) { remove(); return false }
    try {
      mkdirSync(dirname(target), { recursive: true })
      await cloneFile(file.path, target)
    } catch (err) {
      console.warn('could not copy the model from this computer', err)
      remove()
      return false
    }
    written.push(target)
    if (await hashFile(target) !== expected) {
      console.warn('the model found on this computer is not the one Molva needs: downloading it instead')
      remove()
      return false
    }
  }
  for (const file of found.files) {
    const target = join(modelsDir, file.file)
    writeFileSync(target + '.ok', found.hashes[file.file])
    rmSync(target + '.part', { force: true })
  }
  return true
}
