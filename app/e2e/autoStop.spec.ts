import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const main = join(import.meta.dirname, '../out/main/index.js')
const zoom = { bundleId: 'us.zoom.xos', name: 'zoom.us' }

async function launch(o: { settings?: object; env?: Record<string, string> } = {}) {
  const userData = mkdtempSync(join(tmpdir(), 'yogurt-e2e-'))
  writeFileSync(join(userData, 'settings.json'), JSON.stringify({ recordingNotice: { version: 1 }, ...o.settings }))
  const app = await electron.launch({ args: [main], env: { ...process.env, YOGURT_FAKE: '1', YOGURT_USER_DATA: userData, ...o.env } })
  const page = await app.firstWindow()
  await expect(page.getByTestId('home')).toBeVisible()
  return { app, page, userData }
}
type Reading = { micApps: { bundleId: string; name: string }[]; events: unknown[]; runningApps?: string[] }
const fake = <T = unknown>(app: ElectronApplication, fn: string, arg?: unknown) =>
  app.evaluate((_e, [fn, arg]) => (globalThis as unknown as Record<string, Record<string, (a?: unknown) => unknown>>).__fake__[fn as string](arg), [fn, arg] as const) as Promise<T>
const signals = (app: ElectronApplication, r: Reading) => fake(app, 'signals', r)
const advance = (app: ElectronApplication, ms: number) => fake(app, 'advance', ms)
const cards = (app: ElectronApplication) => app.windows().filter((w) => !w.isClosed() && w.url().includes('#prompt')).length
const windowOf = async (app: ElectronApplication, hash: string): Promise<Page> => {
  for (let i = 0; i < 100; i++) {
    const w = app.windows().find((p) => !p.isClosed() && p.url().endsWith(hash))
    if (w) return w
    await new Promise((r) => setTimeout(r, 50))
  }
  throw new Error(`no ${hash} window`)
}
const card = (app: ElectronApplication) => windowOf(app, '#prompt')
const event = () => {
  const start = Date.now() - 60_000
  return { id: 'ev1', title: 'Design review', start, end: start + 30 * 60_000, attendees: [], url: 'https://zoom.us/j/1' }
}
/** a Zoom call starts and Take notes is pressed */
async function callAndRecord(app: ElectronApplication, page: Page) {
  await signals(app, { micApps: [zoom], events: [event()] })
  await (await card(app)).getByTestId('prompt-take-notes').click()
  await expect(page.getByTestId('note-state')).toHaveAttribute('data-state', 'recording')
}

test('mic loss and silence never stop capture or show a prompt', async () => {
  const { app, page } = await launch()
  try {
    await callAndRecord(app, page)
    await fake(app, 'silence', 60_000)
    await signals(app, { micApps: [], events: [event()] })
    await advance(app, 10 * 60_000)
    await expect(page.getByTestId('note-state')).toHaveAttribute('data-state', 'recording')
    expect(cards(app)).toBe(0)
  } finally { await app.close() }
})

test('disabling end reminders leaves recording active past the linked event end', async () => {
  const { app, page } = await launch({ settings: { stopWhenCallEnds: false } })
  try {
    await callAndRecord(app, page)
    await advance(app, 31 * 60_000)
    expect(cards(app)).toBe(0)
    await expect(page.getByTestId('note-state')).toHaveAttribute('data-state', 'recording')
  } finally { await app.close() }
})

test('a recording started by hand with no call is never stopped by itself', async () => {
  const { app, page } = await launch()
  try {
    await fake(app, 'trayClick', 'new')
    await expect(page.getByTestId('note-state')).toHaveAttribute('data-state', 'recording')
    await signals(app, { micApps: [], events: [] })
    await advance(app, 60_000)
    await expect(page.getByTestId('note-state')).toHaveAttribute('data-state', 'recording')
    expect(cards(app)).toBe(0)
  } finally { await app.close() }
})


for (const call of [
  { name: 'Zoom', bundleId: 'us.zoom.CptHost', owner: 'us.zoom.xos' },
  { name: 'FaceTime', bundleId: 'com.apple.avconferenced', owner: 'com.apple.FaceTime' },
]) test(`an agenda recording binds ${call.name} when it arrives later, and is never stopped by itself when its mic goes away`, async () => {
  const { app, page, userData } = await launch()
  try {
    const now = await page.evaluate(() => { const day = new Date(); day.setHours(12, 0, 0, 0); return +day })
    await page.clock.setFixedTime(now)
    await app.evaluate(async (_e, at) => {
      await (globalThis as unknown as { __fake__: { advance(ms: number): Promise<void> } }).__fake__.advance(at - Date.now())
    }, now)
    const e = { ...event(), start: now - 60000, end: now + 1800000 }
    await fake(app, 'calendarEvents', [{ ...e, start: new Date(e.start).toISOString(), end: new Date(e.end).toISOString() }])
    await signals(app, { micApps: [], events: [e] })
    await page.reload()
    await expect(page.getByTestId('new-note')).toHaveText(`Take notes · ${e.title}`)
    const started = await page.evaluate(eventId => window.yogurt.meetings.start(eventId), e.id)
    expect(started).toHaveProperty('id')
    await expect(page.getByTestId('note-state')).toHaveAttribute('data-state', 'recording')
    const id = await page.evaluate(() => window.yogurt.nav.current().then(route => route.slice('/note/'.length)))
    const bound = () => page.evaluate(id => window.yogurt.meetings.get(id).then(m => m?.app), id)
    expect(await bound()).toBeNull()
    await advance(app, 10000)
    // Core Audio can report the audio helper instead of its owning app.
    await signals(app, { micApps: [{ bundleId: call.bundleId, name: 'Audio helper' }], events: [e], runningApps: [call.owner] })
    await expect.poll(bound).toBe(call.name)
    await signals(app, { micApps: [], events: [e] })
    // started by hand: a browser's pre-join screen letting go of the mic stopped one mid-meeting, so it keeps going
    await advance(app, 10_000)
    await expect(page.getByTestId('note-state')).toHaveAttribute('data-state', 'recording')
    const logs = () => readFileSync(join(userData, 'logs/main.log'), 'utf8')
    await expect.poll(logs).toContain(`CALL bind meeting=${id} app=${call.name} via=mic`)
    expect(logs()).not.toContain(`CALL gone meeting=${id}`)
  } finally { await app.close() }
})


test('FaceTime audio/video and handed-off calls offer a card for the shared mic daemon only with FaceTime running', async () => {
  const { app, page, userData } = await launch()
  try {
    const micApps = [{ bundleId: 'com.apple.avconferenced', name: 'avconferenced' }]
    await signals(app, { micApps, events: [], runningApps: [] })
    expect(cards(app)).toBe(0)
    await signals(app, { micApps, events: [], runningApps: ['com.apple.FaceTime'] })
    await (await card(app)).getByTestId('prompt-take-notes').click()
    await expect(page.getByTestId('note-state')).toHaveAttribute('data-state', 'recording')
    const id = await page.evaluate(() => window.yogurt.nav.current().then(route => route.slice('/note/'.length)))
    expect(await page.evaluate(id => window.yogurt.meetings.get(id).then(m => m?.app), id)).toBe('FaceTime')
    await signals(app, { micApps, events: [], runningApps: ['com.apple.FaceTime'] })
    await signals(app, { micApps: [], events: [], runningApps: ['com.apple.FaceTime'] })
    await advance(app, 60_000)
    await expect(page.getByTestId('note-state')).toHaveAttribute('data-state', 'recording')
    expect(cards(app)).toBe(0)
    const logs = readFileSync(join(userData, 'logs/main.log'), 'utf8')
    expect(logs).toContain('CALL offer app=FaceTime mic=com.apple.avconferenced')
  } finally { await app.close() }
})
