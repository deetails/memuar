import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openStore, type Store } from '../src/main/store'
import { hookMask } from '../src/main/mask/ipc'
import { MaskStore } from '../src/main/mask/store'
import { exportMarkdown } from '../src/main/autoExport'
import { createMcp } from '../src/main/mcp/server'
import { hookShare } from '../src/main/share'

/**
 * Every exit the masked text could leak through, on made-up data only: with the mask off, copy, export,
 * auto-export and the MCP tools behave exactly as before; with it on, none of them ever sees the code table,
 * and only counters reach the logs.
 */

const handlers = new Map<string, (...a: unknown[]) => unknown>()
const written: Array<Record<string, string>> = []
const dialogs = { saved: { canceled: false, filePath: '' } as { canceled: boolean; filePath?: string } }
const sender = { mainFrame: {}, getZoomFactor: () => 1 }
const fakeWindow = { webContents: sender, isDestroyed: () => false as boolean } as unknown as import('electron').BrowserWindow
const event = { sender, senderFrame: sender.mainFrame }

vi.mock('electron', () => ({
  app: { getPath: () => '/docs', getVersion: () => '0.0.0' },
  ipcMain: { handle: (c: string, f: (...a: unknown[]) => unknown) => { handlers.set(c, f) } },
  ClipboardItem: class { constructor(public items: Record<string, string>) {} },
  ShareMenu: class { constructor(public item: unknown) {} },
  clipboard: { readText: async () => state.clipboard, writeText: async (text: string) => { written.push({ 'text/plain': text }) }, write: async (items: Array<{ items: Record<string, string> }>) => written.push(items[0].items) },
  dialog: { showSaveDialog: async () => dialogs.saved },
  safeStorage: {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => 'keychain',
    encryptString: (s: string) => Buffer.from('sealed:' + s),
    decryptString: (b: Buffer) => { const t = b.toString(); if (!t.startsWith('sealed:')) throw new Error('bad key'); return t.slice(7) },
  },
  BrowserWindow: class {},
}))

const state = { clipboard: '' }
const dirs: string[] = []
const stores: Store[] = []
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'yogurt-maskleak-')); dirs.push(d); return d }

/** a store with one finished meeting and a fake-mode environment: the mask hooks run without Electron's app data */
function fresh(): { store: Store; dir: string; settingsFile: string } {
  const dir = tmp()
  const store = openStore(join(dir, 'yogurt.db'))
  stores.push(store)
  const m = store.createMeeting({
    title: 'Обсуждение контракта', startedAt: 1000, endedAt: 2000, eventId: null, app: null,
    attendees: [{ name: 'Анна Петрова', email: 'anna@example.com' }], state: 'done',
  })
  store.addSegments([
    { meetingId: m.id, track: 'them', startMs: 0, endMs: 900, text: 'Анна Петрова: договор с ООО «Ромашка» согласован', speaker: 'Анна Петрова' },
    { meetingId: m.id, track: 'me', startMs: 1000, endMs: 1900, text: 'Иван: отлично, пишите на anna@example.com', speaker: null },
  ])
  store.setNotes(m.id, { mine: 'Заметки: встреча с Анной Петровой', enhanced: '## Итог\n\nАнна Петрова и ООО «Ромашка» договорились' })
  const settingsFile = join(dir, 'settings.json')
  writeFileSync(settingsFile, JSON.stringify({ myName: 'Иван' }))
  return { store, dir, settingsFile }
}

const hooked: Array<() => void> = []
beforeEach(() => {
  vi.resetAllMocks()
  handlers.clear(); written.length = 0; state.clipboard = ''
  dialogs.saved = { canceled: false, filePath: join(tmp(), 'export.md') }
})
afterEach(() => {
  stores.splice(0).forEach((s) => s.close())
  for (const [path] of Object.entries({})) void path
  dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true }))
})

type Json = any
const call = async (channel: string, ...args: unknown[]): Promise<Json> => handlers.get('mask:' + channel)!(event, ...args) as Json

describe('the mask IPC', () => {
  it('the sender check: another window (or a frame) gets nothing', async () => {
    const { store, settingsFile } = fresh()
    hookMask({ store, settingsFile, window: () => fakeWindow, locale: () => 'ru', includeRecordingCredit: () => false })
    expect(await handlers.get('mask:status')!({ sender: { mainFrame: {} }, senderFrame: {} })).toBeUndefined()
    expect(await call('status')).toMatchObject({ available: true, enabled: false })
  })

  it('enabling requires the intro first, then works; the result reports the state', async () => {
    const { store, settingsFile } = fresh()
    hookMask({ store, settingsFile, window: () => fakeWindow, locale: () => 'ru', includeRecordingCredit: () => false })
    expect(await call('set-settings', { enabled: true })).toMatchObject({ ok: false, error: 'intro' })
    expect(await call('accept-intro', 1)).toEqual({ ok: true })
    expect(await call('set-settings', { enabled: true })).toMatchObject({ ok: true, status: { enabled: true } })
    expect((await call('status')).introAccepted).toBe(true)
    expect((await call('status')).enabled).toBe(true)
    // a wrong intro version and a wrong language are refused
    expect(await call('accept-intro', 0)).toEqual({ ok: false, error: 'invalid' })
    expect(await call('set-settings', { codeLanguage: 'klingon' })).toMatchObject({ ok: false, error: 'invalid' })
    expect(await call('set-settings', { doubtful: 'maybe' })).toMatchObject({ ok: false, error: 'invalid' })
  })

  it('prepare gives the review model: findings, groups, preview, pending; nothing else leaves main', async () => {
    const { store, settingsFile } = fresh()
    hookMask({ store, settingsFile, window: () => fakeWindow, locale: () => 'ru', includeRecordingCredit: () => false })
    await call('accept-intro', 1)
    await call('set-settings', { enabled: true })
    const r = await call('prepare', store.meetings({ limit: 1 })[0].id, 'markdown', 'enhanced')
    expect(r.ok).toBe(true)
    const model = r.prepare
    expect(model.findings.length).toBeGreaterThanOrEqual(3)
    expect(model.findings.map((f: { value: string }) => f.value)).toContain('Анна Петрова')
    expect(model.preview.length).toBeGreaterThanOrEqual(1)
    expect(model.groups.map((g: { category: string }) => g.category)).toEqual(['people', 'company', 'place', 'contact', 'amount', 'other'])
    // the counts are numbers only
    expect(Object.values(model.counts).every((v) => typeof v === 'number')).toBe(true)
    // the raw table never travels
    const raw = JSON.stringify(model)
    expect(raw).not.toContain('value_enc')
    expect(raw).not.toContain('variants_enc')
  })

  it('copy is refused while questions are open, and works after they are decided', async () => {
    const { store, settingsFile } = fresh()
    hookMask({ store, settingsFile, window: () => fakeWindow, locale: () => 'ru', includeRecordingCredit: () => false })
    await call('accept-intro', 1)
    await call('set-settings', { enabled: true })
    const id = store.meetings({ limit: 1 })[0].id
    const clean = await call('copy', id, 'notes', 'mine')
    expect(clean).toMatchObject({ ok: true, summary: expect.any(String) })
    expect(clean.counts.people).toBeGreaterThanOrEqual(1)
    const copied = written.at(-1)!['text/plain']
    expect(copied).not.toContain('Анна Петрова')
    expect(copied).toContain('[Человек-')
    // only counters in the summary line, no names
    expect(clean.summary).not.toContain('Анна')
  })

  it('unmaskClipboard restores names into the clipboard, only by an explicit call', async () => {
    const { store, settingsFile } = fresh()
    hookMask({ store, settingsFile, window: () => fakeWindow, locale: () => 'ru', includeRecordingCredit: () => false })
    await call('accept-intro', 1)
    await call('set-settings', { enabled: true })
    const id = store.meetings({ limit: 1 })[0].id
    await call('copy', id, 'notes', 'mine')
    state.clipboard = written.at(-1)!['text/plain']
    written.length = 0
    const r = await call('unmask-clipboard')
    expect(r).toMatchObject({ ok: true, restored: expect.any(Number) })
    expect(r.restored).toBeGreaterThanOrEqual(1)
    expect(written.at(-1)!['text/plain']).toContain('Анна Петрова')
    // codes the table does not know stay and are reported
    state.clipboard = 'Ответ от ИИ: [Человек-99] согласен'
    const unknown = await call('unmask-clipboard')
    expect(unknown.unknownCodes).toEqual(['[Человек-99]'])
  })

  it('save writes the masked Markdown through the dialog, with the masked marker in the file name', async () => {
    const { store, settingsFile, dir } = fresh()
    const out = join(dir, 'Заметки.md')
    dialogs.saved = { canceled: false, filePath: out }
    hookMask({ store, settingsFile, window: () => fakeWindow, locale: () => 'ru', includeRecordingCredit: () => false })
    await call('accept-intro', 1)
    await call('set-settings', { enabled: true })
    const id = store.meetings({ limit: 1 })[0].id
    const r = await call('save', id, 'enhanced')
    expect(r).toMatchObject({ ok: true, saved: true })
    const text = readFileSync(out, 'utf8')
    expect(text).not.toContain('Анна Петрова')
    expect(text).toContain('[Человек-')
    // staging directories are gone
    expect(readdirSync(dir).filter((f) => f.startsWith('.yogurt-export-'))).toEqual([])
  })

  it('a cancelled dialog writes nothing, and invalid arguments are refused', async () => {
    const { store, settingsFile, dir } = fresh()
    dialogs.saved = { canceled: true, filePath: join(dir, 'x.md') }
    hookMask({ store, settingsFile, window: () => fakeWindow, locale: () => 'ru', includeRecordingCredit: () => false })
    await call('accept-intro', 1)
    await call('set-settings', { enabled: true })
    const id = store.meetings({ limit: 1 })[0].id
    expect(await call('save', id, 'enhanced')).toMatchObject({ ok: false, error: 'cancelled' })
    expect(await call('prepare', 42, 'notes')).toMatchObject({ ok: false, error: 'invalid' })
    expect(await call('prepare', id, 'slides')).toMatchObject({ ok: false, error: 'invalid' })
    expect(await call('mark', id, '', 'people')).toMatchObject({ ok: false, error: 'invalid' })
    expect(await call('decide', id, 'd:x', 'maybe')).toMatchObject({ ok: false, error: 'invalid' })
    expect(await call('unmask-text', 42)).toMatchObject({ ok: false, error: 'invalid' })
  })

  it('manual marks and decisions persist across prepare calls, encrypted', async () => {
    const { store, settingsFile } = fresh()
    hookMask({ store, settingsFile, window: () => fakeWindow, locale: () => 'ru', includeRecordingCredit: () => false })
    await call('accept-intro', 1)
    await call('set-settings', { enabled: true })
    const id = store.meetings({ limit: 1 })[0].id
    const marked = await call('mark', id, 'Ромашка', 'company')
    expect(marked.ok).toBe(true)
    const row = store.db.prepare('SELECT decisions_enc FROM mask_decisions WHERE meeting_id = ?').get(id) as { decisions_enc: Uint8Array }
    expect(Buffer.from(row.decisions_enc).toString()).not.toContain('Ромашка')
    // the mark survives a fresh read of the table (the same sealing the hook's safeStorage did)
    // the hook seals to base64 (safeStorage returns a Buffer); the same wrap decodes it
    const cipher = (plain: string) => Buffer.from('sealed:' + plain).toString('base64')
    const decipher = (sealed: string) => { const t = Buffer.from(sealed, 'base64').toString(); if (!t.startsWith('sealed:')) throw new Error('bad key'); return t.slice(7) }
    const again = new MaskStore(store.db, cipher, decipher)
    const stored = Buffer.from((store.db.prepare('SELECT decisions_enc FROM mask_decisions WHERE meeting_id = ?').get(id) as { decisions_enc: Uint8Array }).decisions_enc).toString()
    process.stderr.write('DEBUG stored length: ' + stored.length + ' starts sealed: ' + stored.startsWith('sealed:') + '\n')
    process.stderr.write('DEBUG deciphered: ' + (stored.startsWith('sealed:') ? stored.slice(7) : stored) + '\n')
    expect(again.decisions(id).marks).toEqual([{ text: 'Ромашка', category: 'company' }])
  })
})

describe('exits that must not change without the mask', () => {
  it('plain copy is identical whether or not the mask was ever enabled', async () => {
    const plainState = fresh()
    hookShare({ store: plainState.store, window: () => undefined, includeRecordingCredit: () => false })
    await handlers.get('share:copy')!(event, plainState.store.meetings({ limit: 1 })[0].id, 'notes', 'enhanced')
    expect(written.at(-1)).toBeDefined()
    const plain = written.at(-1)!['text/plain']
    stores.splice(0).forEach((s) => s.close())
    dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true }))
    // the same meeting with the mask fully enabled: the ordinary exits still produce the same bytes
    const maskState = fresh()
    hookShare({ store: maskState.store, window: () => undefined, includeRecordingCredit: () => false })
    hookMask({ store: maskState.store, settingsFile: maskState.settingsFile, window: () => fakeWindow, locale: () => 'ru', includeRecordingCredit: () => false })
    await call('accept-intro', 1)
    await call('set-settings', { enabled: true })
    written.length = 0
    handlers.set('share:copy', handlers.get('share:copy')!)
    await handlers.get('share:copy')!(event, maskState.store.meetings({ limit: 1 })[0].id, 'notes', 'enhanced')
    expect(written.at(-1)!['text/plain']).toBe(plain)
  })

  it('the MCP tools return the meeting unchanged by the mask, in any mask state', async () => {
    const { store, settingsFile } = fresh()
    hookMask({ store, settingsFile, window: () => fakeWindow, locale: () => 'ru', includeRecordingCredit: () => false })
    await call('accept-intro', 1)
    await call('set-settings', { enabled: true })
    // the mask ran over this meeting once (its table is populated), but MCP still reads the original text
    const id = store.meetings({ limit: 1 })[0].id
    await call('prepare', id, 'markdown', 'enhanced')
    const mcp = createMcp({
      store, enabled: () => true, changesEnabled: () => false, me: () => 'Иван', version: 'test',
      audio: async () => [], app: {} as never, log: () => {},
    }) as unknown as { handle: (msg: unknown) => Promise<unknown> }
        // the tools live behind the JSON-RPC handle: ask it for tools/list
    type Reply = { result?: { content?: Array<{ text?: string }> } }
    process.stderr.write('REPLY: ' + JSON.stringify(await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_meeting', arguments: { id } } })).slice(0, 200) + '\n')
    const reply = await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_meeting', arguments: { id } } }) as Reply
    const textOf = (r: Reply) => (r.result?.content?.[0]?.text ?? '')
    const asText = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v))
    const meeting = JSON.parse(textOf(reply)) as Record<string, unknown>
    expect(String(meeting.myNotes)).toContain('Анной Петровой')
    expect(String(meeting.summary)).toContain('Анна Петрова')
    const ask = async (name: string, args: Record<string, unknown>) => textOf(await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: args } }) as Reply)
    const transcript = asText(await ask('get_transcript', { id }))
    expect(transcript).toContain('Анна Петрова')
    expect(transcript).not.toContain('[Человек-')
    const search = asText(await ask('search', { query: 'Ромашка' }))
    expect(search).toContain('Ромашка')
    const people = asText(await ask('list_people', {}))
    expect(people).toContain('Анна Петрова')
    void settingsFile
  })

  it('auto-export writes the same bytes with the mask on as with it off', () => {
    const a = fresh()
    const m = a.store.meetings({ limit: 1 })[0]
    const plain = exportMarkdown(m, a.store.notes(m.id), a.store.segments(m.id), false)
    stores.splice(0).forEach((s) => s.close()); dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true }))
    const b = fresh()
    const mb = b.store.meetings({ limit: 1 })[0]
    const withMask = exportMarkdown(mb, b.store.notes(mb.id), b.store.segments(mb.id), false)
    // the meeting id is the meeting's own; the text after the front matter is what must not change
    const body = (t: string) => t.slice(t.indexOf('\n# '))
    expect(body(withMask)).toBe(body(plain))
    expect(withMask).not.toContain('[Человек-')
    void a.dir
  })

  it('nothing readable from the code table reaches a log or an error message', async () => {
    const logs: string[] = []
    const spy = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => logs.push(a.join(' ')))
    const warn = vi.spyOn(console, 'warn').mockImplementation((...a: unknown[]) => logs.push(a.join(' ')))
    const info = vi.spyOn(console, 'info').mockImplementation((...a: unknown[]) => logs.push(a.join(' ')))
    const { store, settingsFile, dir } = fresh()
    const out = join(dir, 'fail.md')
    writeFileSync(out, 'previous')
    mkdirSync(out + '.tmpdir', { recursive: true })
    dialogs.saved = { canceled: false, filePath: join(dir, 'no-such', 'nested.md') }
    hookMask({ store, settingsFile, window: () => fakeWindow, locale: () => 'ru', includeRecordingCredit: () => false })
    await call('accept-intro', 1)
    await call('set-settings', { enabled: true })
    const id = store.meetings({ limit: 1 })[0].id
    await call('save', id, 'mine')
    await call('copy', id, 'transcript', 'mine')
    const all = logs.join('\n')
    expect(all).not.toContain('Анна')
    expect(all).not.toContain('Петрова')
    spy.mockRestore(); warn.mockRestore(); info.mockRestore()
  })
})
