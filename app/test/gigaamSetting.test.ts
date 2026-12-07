import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gigaamOn, loadSettings, migrateSpoken, updateSettings } from '../src/main/settings'
import { hookPreferences } from '../src/main/preferences'

const handlers = vi.hoisted(() => new Map<string, Function>())
vi.mock('electron', () => ({ app: { getPreferredSystemLanguages: () => ['en-US'] },
  ipcMain: { handle: (channel: string, fn: Function) => handlers.set(channel, fn) },
  BrowserWindow: { getAllWindows: () => [] }, nativeTheme: {} }))

let dir = ''
afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); handlers.clear() })

const file = () => { dir = mkdtempSync(join(tmpdir(), 'molva-gigaam-')); return join(dir, 'settings.json') }

describe('GigaAM in Settings → Recording & notes', () => {
  it('no key and a Russian interface: on for Russian, off for English', () => {
    expect(gigaamOn({}, 'ru-RU')).toBe(true)
    expect(gigaamOn({}, 'ru')).toBe(true)
    expect(gigaamOn({}, 'en')).toBe(false)
    expect(gigaamOn({}, 'en-US')).toBe(false)
    expect(gigaamOn({}, 'de-DE')).toBe(false)
  })
  it('the person turned it on: on whatever the language is', () => {
    expect(gigaamOn({ gigaam: true }, 'en')).toBe(true)
    expect(gigaamOn({ gigaam: true }, 'de-DE')).toBe(true)
    expect(gigaamOn({ gigaam: true, spoken: 'uk' }, 'en')).toBe(true)
  })
  it('the person turned it off: off whatever the language is', () => {
    expect(gigaamOn({ gigaam: false }, 'ru-RU')).toBe(false)
    expect(gigaamOn({ gigaam: false, spoken: 'ru' }, 'ru')).toBe(false)
  })
  it('the meetings are in Russian: on whatever the interface is', () => {
    expect(gigaamOn({ spoken: 'ru' }, 'en')).toBe(true)
    expect(gigaamOn({ spoken: 'ru' }, 'de-DE')).toBe(true)
  })
  it('another language of the meetings: off until the person turns it on', () => {
    expect(gigaamOn({ spoken: 'uk' }, 'ru-RU')).toBe(false)
    expect(gigaamOn({ spoken: 'multi' }, 'ru-RU')).toBe(false)
    expect(gigaamOn({ spoken: 'de' }, 'ru-RU')).toBe(false)
  })
})

describe('the spoken language of a Russian interface', () => {
  it('is written down once, when it was never picked', () => {
    const path = file()
    migrateSpoken(path, loadSettings(path), 'ru-RU')
    expect(loadSettings(path).spoken).toBe('ru')
  })
  it('is not written when the language is not Russian', () => {
    const path = file()
    migrateSpoken(path, loadSettings(path), 'en-US')
    expect(loadSettings(path).spoken).toBeUndefined()
  })
  it('is never overwritten: a language that was picked stays', () => {
    const path = file()
    updateSettings(path, { spoken: 'uk' })
    migrateSpoken(path, loadSettings(path), 'ru-RU')
    expect(loadSettings(path).spoken).toBe('uk')
  })
  it('is not written again after it was written once', () => {
    const path = file()
    migrateSpoken(path, loadSettings(path), 'ru-RU')
    updateSettings(path, { spoken: undefined })
    migrateSpoken(path, loadSettings(path), 'ru-RU')
    expect(loadSettings(path).spoken).toBeUndefined()
  })
})

describe('the GigaAM switch in the window', () => {
  const prefs = (path: string, changed?: (on: boolean) => void) => hookPreferences({
    file: path, permissions: {} as Parameters<typeof hookPreferences>[0]['permissions'], ask: false,
    setLogin: vi.fn(), setTrayVisible: vi.fn(), setShowNextMeeting: vi.fn(), setDockVisible: vi.fn(),
    loginOn: () => false, macName: () => '', relaunch: () => false,
    ...(changed ? { gigaamChanged: changed } : {}),
  })

  it('gives the effective value, so the switch matches what is downloaded', () => {
    const path = file()
    const { read } = prefs(path)
    expect(read().gigaam).toBe(false)
    expect(read().gigaamSizeMb).toBe(247)
    updateSettings(path, { gigaam: true })
    expect(prefs(path).read().gigaam).toBe(true)
  })
  it('turns it off by writing false, so it stays off after a restart', () => {
    const path = file()
    const changed = vi.fn()
    const { read } = prefs(path, changed)
    handlers.get('settings:gigaam')!({}, false)
    expect(loadSettings(path).gigaam).toBe(false)
    expect(changed).toHaveBeenCalledWith(false)
    expect(prefs(path).read().gigaam).toBe(false)
  })
  it('takes nothing but a true or a false', () => {
    const path = file()
    const changed = vi.fn()
    prefs(path, changed)
    for (const value of ['yes', 1, null, undefined]) handlers.get('settings:gigaam')!({}, value)
    expect(loadSettings(path).gigaam).toBeUndefined()
    expect(changed).not.toHaveBeenCalled()
  })
  it('is not a beta feature any more', () => {
    const path = file()
    const { read } = prefs(path)
    expect(Object.keys(read().beta)).toEqual(['tellSpeakersApart'])
  })
})
