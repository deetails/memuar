// A smoke test on plain Node (not Electron): node scripts/gigaam-smoke.mjs <model dir> <wav>
import { createRequire } from 'node:module'

const [dir, wav] = process.argv.slice(2)
if (!dir || !wav) {
  console.error('usage: node scripts/gigaam-smoke.mjs <model dir> <wav>')
  process.exit(1)
}

const sherpa = createRequire(import.meta.url)('sherpa-onnx-node')

const t0 = performance.now()
const recognizer = new sherpa.OfflineRecognizer({
  featConfig: { sampleRate: 16000, featureDim: 64 },
  modelConfig: {
    transducer: {
      encoder: `${dir}/encoder.int8.onnx`,
      decoder: `${dir}/decoder.onnx`,
      joiner: `${dir}/joiner.onnx`,
    },
    tokens: `${dir}/tokens.txt`,
    numThreads: 2,
    provider: 'cpu',
    debug: 0,
    modelType: 'nemo_transducer',
  },
})
const loadMs = performance.now() - t0

const wave = sherpa.readWave(wav)
const samples = wave.samples
const seconds = samples.length / wave.sampleRate

const t1 = performance.now()
const stream = recognizer.createStream()
stream.acceptWaveform({ sampleRate: wave.sampleRate, samples })
recognizer.decode(stream)
const r = recognizer.getResult(stream)
const decodeMs = performance.now() - t1

console.log('text:', r.text.trim())
console.log(`audio: ${seconds.toFixed(2)} s`)
console.log(`load: ${(loadMs / 1000).toFixed(2)} s`)
console.log(`decode: ${(decodeMs / 1000).toFixed(2)} s`)
console.log(`faster than realtime: ${(seconds / (decodeMs / 1000)).toFixed(1)}x`)
