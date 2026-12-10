import { beforeEach, describe, expect, it, vi } from 'vitest'
import { callAppId, callAppName } from '../src/main/detect'
import { Watcher } from '../src/main/watch'
import type { Reading } from '../src/main/detectSignals'
import type { Meeting } from '../src/main/store'
import type { CalEvent } from '../src/main/calendar'

const MIN = 60_000
const zoom = { bundleId: 'us.zoom.xos', name: 'zoom.us' }
let clock = 1_000_000_000_000
let reading: Reading
let active: Meeting | null
let log: string[]
let w: Watcher

const ev = (o: Partial<CalEvent> = {}): CalEvent => ({ id: 'e1', title: 'Review', start: clock, end: clock + 30 * MIN, attendees: [], url: null, ...o })
const meeting = (o: Partial<Meeting> = {}): Meeting => ({ id: 'm1', title: 'Review', startedAt: clock, endedAt: null, eventId: null, app: 'Zoom', attendees: [], state: 'recording', language: null, titleSource: 'generic', ...o })

beforeEach(() => {
  clock = 1_000_000_000_000; reading = { micApps: [], events: [] }; active = null; log = []
  w = new Watcher({
    read: async () => reading, now: () => clock, active: () => active,
    bindApp: (_id, app) => (active = { ...active!, app }),
    offer: (p) => log.push('offer:' + p.key), askStop: () => log.push('stop'), hide: () => log.push('hide'),
  })
})

describe('start cards', () => {
  // A real call: Zoom lets go of the mic for a few seconds when someone switches headsets or toggles mute, and the
  // calendar event can end while the call goes on. None of that is a new call: one offer per call, never a stream of them.
  it('a mic blip in the middle of a call neither takes the card down nor offers again', async () => {
    reading = { micApps: [zoom], events: [] }
    await w.tick()
    for (const gap of [3_000, 20_000, 90_000]) {
      reading = { micApps: [], events: [] }; clock += gap; await w.tick()
      reading = { micApps: [zoom], events: [] }; clock += 3_000; await w.tick()
    }
    expect(log).toEqual(['offer:app:us.zoom.xos'])
  })
  it('a closed card stays closed through mic blips for the rest of that call', async () => {
    reading = { micApps: [zoom], events: [] }
    await w.tick()
    w.dismiss('app:us.zoom.xos')
    for (let i = 0; i < 4; i++) {
      reading = { micApps: [], events: [] }; clock += 10_000; await w.tick()
      reading = { micApps: [zoom], events: [] }; clock += 3_000; await w.tick()
    }
    expect(log.filter((l) => l.startsWith('offer'))).toHaveLength(1)
  })
  it('the calendar event ending while the call goes on is not a new call', async () => {
    const e = ev({ end: clock + 30 * MIN })
    reading = { micApps: [zoom], events: [e] }
    await w.tick()
    clock += 60 * MIN
    reading = { micApps: [zoom], events: [] }
    await w.tick(); clock += 3_000; await w.tick()
    expect(log.filter((l) => l.startsWith('offer'))).toEqual([`offer:event:e1:${e.start}`])
  })
  it('after a recording ends, the call app coming back is a new call: back-to-back meetings each get an offer', async () => {
    reading = { micApps: [zoom], events: [] }
    await w.tick()
    active = meeting(); await w.tick()
    active = null; w.cleared(); await w.tick()
    reading = { micApps: [], events: [] }; clock += 3_000; await w.tick()
    reading = { micApps: [zoom], events: [] }; clock += 3_000; await w.tick()
    expect(log.filter((l) => l.startsWith('offer'))).toEqual(['offer:app:us.zoom.xos', 'offer:app:us.zoom.xos'])
  })
  it('a recording started and stopped between two looks still closes its call', async () => {
    reading = { micApps: [zoom], events: [] }
    await w.tick()
    // Take notes, then Stop, both before the next look
    w.cleared(); w.cleared()
    reading = { micApps: [], events: [] }; clock += 3_000; await w.tick()
    reading = { micApps: [zoom], events: [] }; clock += 3_000; await w.tick()
    expect(log.filter((l) => l.startsWith('offer'))).toEqual(['offer:app:us.zoom.xos', 'offer:app:us.zoom.xos'])
  })
  it('a different calendar meeting starting on the same app is a new call', async () => {
    const first = ev({ id: 'e1', start: clock, end: clock + 30 * MIN })
    reading = { micApps: [zoom], events: [first] }
    await w.tick()
    w.dismiss(`event:e1:${first.start}`)
    clock += 31 * MIN
    const next = ev({ id: 'e2', title: 'Next', start: clock - MIN, end: clock + 30 * MIN })
    reading = { micApps: [zoom], events: [next] }
    await w.tick()
    expect(log.filter((l) => l.startsWith('offer'))).toEqual([`offer:event:e1:${first.start}`, `offer:event:e2:${next.start}`])
  })
  it('two minutes off the mic ends the call: the next one gets its own offer', async () => {
    reading = { micApps: [zoom], events: [] }
    await w.tick()
    w.dismiss('app:us.zoom.xos')
    reading = { micApps: [], events: [] }; await w.tick(); clock += 2 * MIN; await w.tick()
    reading = { micApps: [zoom], events: [] }; await w.tick()
    expect(log.filter((l) => l.startsWith('offer'))).toHaveLength(2)
  })
  it('offers nothing while the first run is still being set up, then offers the call once it is done', async () => {
    let ready = false
    const x = new Watcher({ read: async () => reading, now: () => clock, active: () => active, bindApp: (_id, app) => (active = { ...active!, app }),
      offer: (p) => log.push('offer:' + p.key), askStop: () => log.push('stop'), hide: () => log.push('hide'), ready: () => ready })
    reading = { micApps: [zoom], events: [] }
    await x.tick(); await x.tick()
    expect(log).toEqual([])
    ready = true
    await x.tick()
    expect(log).toEqual(['offer:app:us.zoom.xos'])
  })
  it('offers once per meeting, not on every tick', async () => {
    reading = { micApps: [zoom], events: [ev()] }
    await w.tick(); await w.tick(); await w.tick()
    expect(log).toHaveLength(1)
  })
  it('takes the card down when the call stops before a click, and offers again for a new call', async () => {
    reading = { micApps: [zoom], events: [] }
    await w.tick()
    reading = { micApps: [], events: [] }
    await w.tick(); clock += 2 * MIN; await w.tick()
    reading = { micApps: [zoom], events: [] }
    await w.tick()
    expect(log).toEqual(['offer:app:us.zoom.xos', 'hide', 'offer:app:us.zoom.xos'])
  })
  it('a closed card stays quiet while the app holds the mic, and is forgiven when it lets go', async () => {
    reading = { micApps: [zoom], events: [] }
    await w.tick()
    w.dismiss('app:us.zoom.xos')
    await w.tick(); await w.tick()
    expect(log).toEqual(['offer:app:us.zoom.xos'])
    reading = { micApps: [], events: [] }
    await w.tick(); clock += 2 * MIN; await w.tick()
    expect(w.dismissed.size).toBe(0)
    reading = { micApps: [zoom], events: [] }
    await w.tick()
    expect(log.filter((l) => l.startsWith('offer'))).toHaveLength(2)
  })
  it('a helper process of the app does not forgive the dismissal', async () => {
    w.dismiss('app:us.zoom.xos')
    reading = { micApps: [{ bundleId: 'us.zoom.xos.helper', name: 'x' }], events: [], runningApps: ['us.zoom.xos'] }
    await w.tick()
    expect(w.dismissed.has('app:us.zoom.xos')).toBe(true)
  })
  it('finishing in Molva while the call app still holds the mic: no card for that call, and the next call still gets one', async () => {
    reading = { micApps: [zoom], events: [] }
    active = meeting()
    await w.tick(); await w.tick()
    // Finish in Molva; Zoom keeps the mic a few seconds longer
    active = null; w.cleared()
    await w.tick(); clock += 5000; await w.tick()
    expect(log.filter((l) => l.startsWith('offer'))).toEqual([])
    // the call ends, and a new one starts later
    reading = { micApps: [], events: [] }
    await w.tick(); clock += 2 * MIN; await w.tick()
    reading = { micApps: [zoom], events: [] }
    await w.tick()
    expect(log.filter((l) => l.startsWith('offer'))).toEqual(['offer:app:us.zoom.xos'])
  })
  it('finishing during a calendar meeting: no card for that event either', async () => {
    const e = ev()
    reading = { micApps: [zoom], events: [e] }
    active = meeting({ eventId: e.id })
    await w.tick()
    active = null; w.cleared()
    await w.tick(); clock += 5000; await w.tick()
    expect(log.filter((l) => l.startsWith('offer'))).toEqual([])
  })
  it('a closed event card stays quiet for good', async () => {
    const e = ev()
    reading = { micApps: [zoom], events: [e] }
    await w.tick()
    w.dismiss(`event:e1:${e.start}`)
    reading = { micApps: [], events: [e] }; await w.tick()
    reading = { micApps: [zoom], events: [e] }; await w.tick()
    expect(log.filter((l) => l.startsWith('offer'))).toHaveLength(1)
  })
  it('no card while recording', async () => {
    active = meeting()
    reading = { micApps: [zoom], events: [] }
    await w.tick()
    expect(log).toEqual([])
  })
})

describe('binding a call after any recording start', () => {
  beforeEach(() => { active = meeting({ app: null }) })
  it.each([zoom, { bundleId: 'us.zoom.CptHost', name: 'CptHost' }, { bundleId: 'com.apple.avconferenced', name: 'avconferenced' }])('binds $bundleId ten seconds after a start by hand', async (mic) => {
    const info = vi.spyOn(console, 'info')
    const appName = callAppName(callAppId(mic.bundleId)!)!
    await w.tick(); clock += 10_000
    reading = { micApps: [mic], events: [], runningApps: [callAppId(mic.bundleId)!] }; await w.tick()
    expect(active?.app).toBe(appName)
    reading = { micApps: [], events: [] }; clock += 10_000; await w.tick()
    expect(log).toEqual([])
    clock += 20_000; await w.tick()
    expect(log).toEqual([])
    expect(info.mock.calls.map(([line]) => line).filter((l) => !String(l).startsWith('CALL stop-card'))).toEqual([
      'CALL watch meeting=m1 app=none', `CALL bind meeting=m1 app=${appName} via=mic`,
    ])
    info.mockRestore()
  })
  it('binds a call already on the mic, and does not switch to a different app', async () => {
    reading = { micApps: [zoom], events: [] }; await w.tick()
    expect(active?.app).toBe('Zoom')
    reading = { micApps: [{ bundleId: 'com.microsoft.teams2', name: 'Teams' }], events: [] }
    clock += 10_000; await w.tick()
    // started by hand: bound, but never stopped by itself
    expect(active?.app).toBe('Zoom'); expect(log).toEqual([])
  })
  it('uses a fresh pre-start observation once, including a dismissed offer', async () => {
    active = null; reading = { micApps: [zoom], events: [] }; await w.tick()
    w.dismiss('app:us.zoom.xos'); active = meeting({ app: null }); w.cleared()
    reading = { micApps: [], events: [] }; clock += 3000; await w.tick()
    expect(active?.app).toBe('Zoom')
    clock += 10_000; await w.tick(); expect(log).not.toContain('auto:m1')
  })
  it('does not bind an unrelated microphone app or an unqualified browser', async () => {
    reading = { micApps: [{ bundleId: 'com.apple.VoiceMemos', name: 'Voice Memos' }, { bundleId: 'com.google.Chrome', name: 'Chrome' }], events: [] }
    await w.tick(); expect(active?.app).toBeNull()
  })
  it('does not reuse an old call observation for a later recording', async () => {
    active = null; reading = { micApps: [zoom], events: [] }; await w.tick()
    clock += 60_000; active = meeting({ app: null }); reading = { micApps: [], events: [] }
    await w.tick(); expect(active?.app).toBeNull()
  })
})



describe('on a call', () => {
  it('a call app on the mic is a call, even unrecorded or with its card closed; it ends when the app lets go', async () => {
    expect(w.onCall()).toBe(false)
    reading = { micApps: [zoom], events: [] }
    await w.tick()
    expect(w.onCall()).toBe(true)
    w.dismiss('app:Zoom')
    await w.tick()
    expect(w.onCall()).toBe(true)
    reading = { micApps: [], events: [] }
    await w.tick()
    expect(w.onCall()).toBe(false)
  })
  it('recording is a call too', () => {
    active = meeting()
    expect(w.onCall()).toBe(true)
  })
})


describe('meeting end reminders', () => {
  it('uses the linked event end even with start detection off and retries every 15 minutes', async () => {
    w.setDetectionEnabled(false)
    log = []
    active = meeting({ app: null, eventId: 'e1', eventEndedAt: clock + MIN })
    await w.tick()
    expect(log).toEqual([])
    clock += MIN
    await w.tick()
    expect(log).toEqual(['stop'])
    clock += 15 * MIN
    await w.tick()
    expect(log).toEqual(['stop', 'stop'])
    w.dismissStop()
    clock += 15 * MIN - 1
    await w.tick()
    expect(log).toEqual(['stop', 'stop'])
    clock++
    await w.tick()
    expect(log).toEqual(['stop', 'stop', 'stop'])
    expect(active.state).toBe('recording')
  })

  it('requires confirmed process absence and debounces the disappearance', async () => {
    active = meeting()
    reading.micApps = [zoom]
    await w.tick()
    reading = { micApps: [], events: [], checkedApp: 'Zoom', appRunning: true }
    clock += 10 * MIN
    await w.tick()
    expect(log).toEqual([])
    reading.appRunning = false
    await w.tick()
    clock += 29_999
    await w.tick()
    expect(log).toEqual([])
    clock++
    await w.tick()
    expect(log).toEqual(['stop'])
    reading.appRunning = true
    await w.tick()
    expect(log).toEqual(['stop', 'hide'])
  })

  it('uses the existing window signal and withdraws the prompt when the call returns', async () => {
    let goneMs = 7_999
    let enabled = false
    w = new Watcher({ read: async () => reading, now: () => clock, active: () => active,
      bindApp: vi.fn(), offer: vi.fn(), askStop: () => log.push('stop'), hide: () => log.push('hide'),
      endReminderEnabled: () => enabled, callWindow: () => ({ goneMs }) })
    active = meeting()
    reading.micApps = [zoom]
    await w.tick()
    goneMs++
    await w.tick()
    expect(log).toEqual([])
    enabled = true
    await w.tick()
    expect(log).toEqual(['stop'])
    goneMs = 0
    await w.tick()
    expect(log).toEqual(['stop', 'hide'])
  })

  it('does not ask after prolonged mic loss but prompts without stopping when the call window closes', async () => {
    let goneMs = 0
    const askStop = vi.fn()
    w = new Watcher({ read: async () => reading, now: () => clock, active: () => active,
      bindApp: vi.fn(), offer: vi.fn(), askStop, hide: vi.fn(), callWindow: () => ({ goneMs }) })
    const recording = active = meeting()
    reading.micApps = [zoom]
    await w.tick()
    reading.micApps = []
    await w.tick()
    clock += 30 * MIN
    await w.tick()
    expect(askStop).not.toHaveBeenCalled()

    goneMs = 8_000
    await w.tick()
    await w.tick()
    expect(askStop).toHaveBeenCalledExactlyOnceWith(recording)
    expect(active).toBe(recording)
    expect(recording.state).toBe('recording')
  })
})

describe('automatic meeting detection', () => {
  it('withdraws the offer immediately and only offers again after detection is enabled', async () => {
    reading = { micApps: [zoom], events: [] }
    await w.tick()
    expect(log).toEqual(['offer:app:us.zoom.xos'])
    w.setDetectionEnabled(false)
    expect(w.onCall()).toBe(false)
    await w.tick()
    expect(log).toEqual(['offer:app:us.zoom.xos', 'hide'])
    w.setDetectionEnabled(true)
    await w.tick()
    expect(log.at(-1)).toBe('offer:app:us.zoom.xos')
  })

  it('skips signal reads while off and discards a read started before an off/on cycle', async () => {
    let finish!: (reading: Reading) => void
    const read = vi.fn(() => new Promise<Reading>(resolve => { finish = resolve }))
    w = new Watcher({ read, now: () => clock, active: () => active, bindApp: vi.fn(), offer: vi.fn(p => log.push(p.key)), askStop: vi.fn(), hide: vi.fn() })
    const old = w.tick()
    w.setDetectionEnabled(false)
    w.setDetectionEnabled(true)
    finish({ micApps: [zoom], events: [] })
    await old
    expect(log).toEqual([])
    w.setDetectionEnabled(false)
    await w.tick()
    expect(read).toHaveBeenCalledTimes(1)
  })
})
