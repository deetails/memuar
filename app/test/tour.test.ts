import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { hookPreferences } from '../src/main/preferences'
import { loadSettings, updateSettings } from '../src/main/settings'
import { templatesInBuild, tourCards, tourSeen, tourShown } from '../src/shared/tour'

const handlers = vi.hoisted(() => new Map<string, Function>())
const windows = vi.hoisted(() => ({ list: [] as { isDestroyed(): boolean; webContents: { send(channel: string): void } }[] }))
vi.mock('electron', () => ({ app: { getPreferredSystemLanguages: () => ['en-US'] },
  ipcMain: { handle: (channel: string, fn: Function) => handlers.set(channel, fn) },
  BrowserWindow: { getAllWindows: () => windows.list }, nativeTheme: {} }))
let dir: string | undefined
afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = undefined; handlers.clear(); windows.list = [] })

const deps = (file: string) => ({ file, permissions: {} as Parameters<typeof hookPreferences>[0]['permissions'], ask: false,
  setLogin: vi.fn(), setTrayVisible: vi.fn(), setShowNextMeeting: vi.fn(), setDockVisible: vi.fn(),
  loginOn: () => false, macName: () => '', relaunch: () => false })

describe('the product tour', () => {
  it('shows once after the first run, and not at all when it was already seen', () => {
    expect(tourShown({ firstRunDone: true })).toBe(true)
    expect(tourShown({ firstRunDone: true, seen: false })).toBe(true)
    expect(tourShown({ firstRunDone: true, seen: true })).toBe(false)
    // the first run still on screen: the tour waits
    expect(tourShown({ firstRunDone: false })).toBe(false)
    expect(tourShown({ firstRunDone: false, seen: false })).toBe(false)
  })
  it('a missing flag and false both mean it has to be shown', () => {
    expect(tourSeen({})).toBe(false)
    expect(tourSeen({ tourSeen: false })).toBe(false)
    expect(tourSeen({ tourSeen: true })).toBe(true)
  })
  it('has the cards of the ТЗ, without the templates one while there are no templates', () => {
    expect(templatesInBuild).toBe(false)
    expect(tourCards().map((c) => c.id)).toEqual(['local', 'record', 'text', 'notes', 'search', 'settings'])
    // the notes card does not promise templates
    expect(tourCards().map((c) => c.text).join(' ')).not.toMatch(/template/i)
    // and the settings card says GigaAM is in Settings, not in Beta
    expect(tourCards().at(-1)!.text).toContain('GigaAM')
    expect(tourCards().at(-1)!.text).not.toContain('Beta')
  })
  it('promises only what is in this build: no live GigaAM, no WER, no website', () => {
    const all = tourCards().map((c) => `${c.title} ${c.text}`).join(' ')
    expect(all).not.toMatch(/live transcript.{0,40}GigaAM/i)
    expect(all).not.toMatch(/\d+(\.\d+)?\s*%/i)
    expect(all).not.toMatch(/https?:\/\//)
    // GigaAM is the more accurate Russian transcription after the meeting
    expect(tourCards()[2].text).toContain('After the meeting')
  })
})

describe('the tour flag', () => {
  it('is written when the tour is skipped or finished, and read back', () => {
    dir = mkdtempSync(join(tmpdir(), 'yogurt-tour-'))
    const file = join(dir, 'settings.json')
    hookPreferences(deps(file))
    expect(handlers.get('onboarding:tour-state')!()).toEqual({ seen: false })
    handlers.get('onboarding:tour-done')!()
    expect(loadSettings(file).tourSeen).toBe(true)
    expect(handlers.get('onboarding:tour-state')!()).toEqual({ seen: true })
  })
  it('"show the tour again" opens it without touching the first run', () => {
    dir = mkdtempSync(join(tmpdir(), 'yogurt-tour-'))
    const file = join(dir, 'settings.json')
    const send = vi.fn()
    windows.list = [{ isDestroyed: () => false, webContents: { send } }]
    const prefs = hookPreferences(deps(file))
    // a profile that has been through the first run
    updateSettings(file, { welcomed: true, introSeen: true, tourSeen: true })
    prefs.tourAgain()
    expect(send).toHaveBeenCalledWith('tour:open')
    // the first run is untouched, so the microphone is not asked again
    const s = loadSettings(file)
    expect(s.welcomed).toBe(true)
    expect(s.introSeen).toBe(true)
    expect(s.tourSeen).toBe(false)
  })
})
