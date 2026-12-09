import { useEffect, useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import type { FoundModels } from '../src/shared/models'

vi.mock('react', async original => ({ ...await original<typeof import('react')>(), useState: vi.fn(), useEffect: vi.fn() }))
import { useFoundModels } from '../src/renderer/src/foundModels'

const found: FoundModels = { models: [{ id: 'gemma-4-e4b/Q4_0-it', name: 'Gemma 4 E4B', source: '~/Library/Application Support/Yogurt/models/llm', bytes: 5_150_000_000 }] }

/** the api the renderer sees: the pending question, and the ones that come later */
function stubApi(pending: FoundModels | null) {
  const listeners: ((f: FoundModels) => void)[] = []
  const taken: (FoundModels | null)[] = []
  vi.stubGlobal('window', { yogurt: { models: {
    takeFound: async () => { taken.push(pending); return pending },
    onFound: (cb: (f: FoundModels) => void) => { listeners.push(cb); return () => {} },
  } } })
  return { listeners, taken }
}
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks() })

// Follow the hook lifecycle without a browser.
function harness<T>(draw: () => T) {
  const slots: unknown[] = [], effects: Array<{ deps?: readonly unknown[]; cleanup?: (() => void) | void }> = []
  let index = 0, effectIndex = 0
  const api = {
    render() {
      index = effectIndex = 0
      vi.mocked(useState).mockImplementation((initial?: unknown): [unknown, (value: unknown) => void] => {
        const i = index++
        if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial
        return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value }]
      })
      const pending: Array<() => void> = []
      vi.mocked(useEffect).mockImplementation((effect, deps) => {
        const i = effectIndex++, old = effects[i]
        if (!old || !deps || deps.some((dep, n) => dep !== old.deps?.[n])) pending.push(() => {
          old?.cleanup?.(); effects[i] = { deps, cleanup: effect() }
        })
      })
      const result = draw()
      pending.forEach(effect => effect())
      return result
    },
    unmount() { effects.forEach(effect => effect.cleanup?.()) },
  }
  return api
}

/** the hook's value after it has settled: React draws again once the state changed */
async function settled() {
  const view = harness(() => useFoundModels())
  const first = view.render()
  await Promise.resolve()
  await Promise.resolve()
  return { view, value: view.render() }
}

it('takes the pending question when the page comes up, so a question asked earlier is not lost', async () => {
  const { taken } = stubApi(found)
  const { value } = await settled()
  expect(taken).toEqual([found])
  expect(value[0]?.models[0].name).toBe('Gemma 4 E4B')
})

it('shows a question that comes later', async () => {
  const { listeners } = stubApi(null)
  const view = harness(() => useFoundModels())
  view.render()
  await Promise.resolve()
  expect(view.render()[0]).toBeUndefined()
  listeners[0](found)
  expect(view.render()[0]?.models[0].id).toBe('gemma-4-e4b/Q4_0-it')
})

it('keeps the question that came later when the pending one arrives after it', async () => {
  const { listeners } = stubApi(found)
  const view = harness(() => useFoundModels())
  view.render()
  listeners[0]({ models: [{ id: 'newer', name: 'Newer model', source: '~/models', bytes: 1 }] })
  await Promise.resolve()
  await Promise.resolve()
  expect(view.render()[0]?.models[0].id).toBe('newer')
})
