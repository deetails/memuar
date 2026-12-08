import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { autoUpdateOn, loadSettings, updateSettings } from '../src/main/settings'

let dir = ''
afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }) })

const file = () => { dir = mkdtempSync(join(tmpdir(), 'molva-autoupdate-')); return join(dir, 'settings.json') }

describe('automatic updates', () => {
  it('are off until the person turns them on: there is no release to fetch yet', () => {
    expect(autoUpdateOn({})).toBe(false)
    expect(autoUpdateOn({ autoUpdate: undefined })).toBe(false)
  })
  it('stay on once the person turned them on', () => {
    expect(autoUpdateOn({ autoUpdate: true })).toBe(true)
  })
  it('stay off once the person turned them off', () => {
    expect(autoUpdateOn({ autoUpdate: false })).toBe(false)
  })
  it('keep the choice in the saved settings', () => {
    const path = file()
    expect(loadSettings(path).autoUpdate).toBeUndefined()
    updateSettings(path, { autoUpdate: true })
    expect(autoUpdateOn(loadSettings(path))).toBe(true)
    updateSettings(path, { autoUpdate: false })
    expect(autoUpdateOn(loadSettings(path))).toBe(false)
  })
})
