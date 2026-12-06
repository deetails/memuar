import { utilityProcess } from 'electron'
import { workerEnv } from '../voices/process'
import type { GigaamEvent, GigaamPaths, GigaamRequest } from './gigaamWorker'

/**
 * GigaAM transcription as a client in the main process (worker.ts runs in a utility process): the process starts
 * lazily at the first read, stays for idleMs without requests and is gone after, rising again at the next one.
 * Requests go one at a time, by id; if the process died the read rejects, and a retry is the caller's business.
 */
export type GigaamEngine = {
  read: (samples: Float32Array) => Promise<{ text: string; tokens: string[]; timestamps: number[] }>
  close: () => void
}

export function createGigaamEngine(options: {
  workerPath: string
  paths: () => GigaamPaths | undefined
  threads?: number
  idleMs?: number
}): GigaamEngine {
  const idleMs = options.idleMs ?? 120000
  let proc: Electron.UtilityProcess | undefined, nextId = 0, timer: NodeJS.Timeout | undefined
  const pending = new Map<number, { resolve: (r: { text: string; tokens: string[]; timestamps: number[] }) => void; reject: (e: Error) => void }>()

  const stop = () => {
    if (timer) { clearTimeout(timer); timer = undefined }
    for (const [, p] of pending) p.reject(new Error('the GigaAM process was closed'))
    pending.clear()
    if (proc) { proc.kill(); proc = undefined }
  }

  const start = () => {
    proc = utilityProcess.fork(options.workerPath, [], { serviceName: 'Kefir GigaAM', env: workerEnv(process.env) })
    proc.on('message', (e: GigaamEvent) => {
      if (e.type === 'ready') return
      const wait = 'id' in e && e.id !== undefined ? pending.get(e.id) : undefined
      if (wait) {
        pending.delete(e.id!)
        if (e.type === 'result') wait.resolve({ text: e.text, tokens: e.tokens, timestamps: e.timestamps })
        else wait.reject(new Error(e.type === 'error' ? e.message : 'an answer that was not asked for'))
        if (!pending.size) timer = setTimeout(stop, idleMs)
      }
    })
    proc.on('exit', code => {
      proc = undefined
      for (const [, p] of pending) p.reject(new Error(`the GigaAM process ended (${code})`))
      pending.clear()
    })
    const paths = options.paths()
    if (!paths) throw new Error('the GigaAM model is not downloaded')
    proc.postMessage({ type: 'init', paths, threads: options.threads ?? 2 } satisfies GigaamRequest)
    return proc
  }

  return {
    read: samples => new Promise((resolve, reject) => {
      try {
        if (!proc) proc = start()
      } catch (e) { reject(e instanceof Error ? e : new Error(String(e))); return }
      if (timer) { clearTimeout(timer); timer = undefined }
      const id = nextId++
      pending.set(id, { resolve, reject })
      // copied, not handed over: Electron's processes refuse memory owned by a native addon
      proc.postMessage({ type: 'read', id, samples: Float32Array.from(samples) } satisfies GigaamRequest)
    }),
    close: stop,
  }
}
