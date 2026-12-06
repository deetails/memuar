import { createRequire } from 'node:module'

/**
 * GigaAM transcription in a utility process of its own: the model takes a second to load and decoding holds the CPU,
 * and the app stays responsive meanwhile. Started lazily by gigaamProcess.ts (out/main/gigaam.js).
 */
export type GigaamPaths = { encoder: string; decoder: string; joiner: string; tokens: string }
export type GigaamRequest = { type: 'init'; paths: GigaamPaths; threads: number } | { type: 'read'; id: number; samples: Float32Array }
export type GigaamEvent =
  | { type: 'ready' }
  | { type: 'result'; id: number; text: string; tokens: string[]; timestamps: number[] }
  | { type: 'error'; id?: number; message: string }

const RATE = 16000

type Recognizer = {
  createStream: () => {
    acceptWaveform: (w: { sampleRate: number; samples: Float32Array }) => void
  }
  decode: (stream: unknown) => void
  getResult: (stream: unknown) => { text: string; tokens: string[]; timestamps: number[] }
}

let recognizer: Recognizer | undefined

process.parentPort.on('message', ({ data }: { data: GigaamRequest }) => {
  const send = (e: GigaamEvent) => process.parentPort.postMessage(e)
  void (async () => {
    const { id } = data as { id?: number }
    try {
      if (data.type === 'init') {
        // loaded here, not at the top: a missing native library becomes an error message, not a crash before listening
        const sherpa = createRequire(import.meta.url)('sherpa-onnx-node')
        recognizer = new sherpa.OfflineRecognizer({
          featConfig: { sampleRate: RATE, featureDim: 64 },
          modelConfig: {
            transducer: { encoder: data.paths.encoder, decoder: data.paths.decoder, joiner: data.paths.joiner },
            tokens: data.paths.tokens, numThreads: data.threads, provider: 'cpu', debug: 0, modelType: 'nemo_transducer',
          },
        })
        send({ type: 'ready' })
        return
      }
      if (!recognizer) throw new Error('the GigaAM engine was not initialized')
      const stream = recognizer.createStream()
      stream.acceptWaveform({ sampleRate: RATE, samples: data.samples })
      recognizer.decode(stream)
      // copied, not handed over: Electron's processes refuse memory owned by a native addon ("External buffers are not allowed")
      const r = recognizer.getResult(stream)
      send({ type: 'result', id: data.id, text: r.text, tokens: [...(r.tokens ?? [])], timestamps: [...(r.timestamps ?? [])] })
    } catch (e) {
      send({ type: 'error', id, message: e instanceof Error ? e.message : String(e) })
    }
  })()
})
