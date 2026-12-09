import { mkdtempSync, mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RECORDING_NOTICE_VERSION, recordingNoticeNeeded } from '../src/main/settings'
import { forgetOrphans } from '../src/main/voices/cache'

describe('recording notice consent', () => {
  it('is needed when no notice was accepted yet', () => {
    expect(recordingNoticeNeeded({})).toBe(true)
  })
  it('is needed again after the rules change (another version)', () => {
    expect(recordingNoticeNeeded({ recordingNotice: { version: RECORDING_NOTICE_VERSION - 1, at: 1 } })).toBe(true)
  })
  it('is not needed once this version was accepted', () => {
    expect(recordingNoticeNeeded({ recordingNotice: { version: RECORDING_NOTICE_VERSION, at: 1 } })).toBe(false)
  })
})

describe('forgetOrphans', () => {
  it('removes voice caches of meetings that are gone, keeps the rest', () => {
    const dir = mkdtempSync(join(tmpdir(), 'voices-'))
    for (const id of ['keep', 'gone']) { mkdirSync(join(dir, id)); writeFileSync(join(dir, id, 'voices.cache'), 'x') }
    const removed = forgetOrphans(dir, new Set(['keep']))
    expect(removed).toBe(1)
    expect(existsSync(join(dir, 'keep', 'voices.cache'))).toBe(true)
    expect(existsSync(join(dir, 'gone', 'voices.cache'))).toBe(false)
  })
  it('does nothing when the meetings folder does not exist', () => {
    expect(forgetOrphans(join(tmpdir(), 'no-such-meetings-folder-xyz'), new Set())).toBe(0)
  })
})
