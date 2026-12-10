import type { Meeting } from './store'
import { callAppName, decide, windowGone, type Prompt, type Signals } from './detect'
import type { Reading } from './detectSignals'

/** Everything the watcher needs from outside, so tests and fake mode can stand in */
export type WatchDeps = {
  read(now: number): Promise<Reading>
  now(): number
  active(): Meeting | null
  bindApp(id: string, app: string): Meeting | undefined
  /** offer to take notes */
  offer(p: Prompt): void
  /** the first run is set up (onboarding done): until then no call is offered, the mic and models may not be ready */
  ready?(): boolean
  /** ask whether to stop */
  askStop(m: Meeting): void
  /** take down whichever card is up */
  hide(): void
  endReminderEnabled?(): boolean
  /** the call names reader's view of the meeting's call window: null before a call window with people was seen */
  callWindow?(meetingId: string): { goneMs: number } | null
}

const SNOOZE = 15 * 60_000

/** Offers notes when a call starts and a stop prompt when the call or its linked event ends. */
/** how long a call app must be off the mic before its call is over and the next one is offered again */
export const NEW_CALL_MS = 2 * 60_000

export class Watcher {
  readonly dismissed = new Set<string>()
  private shown: string | null = null // key of the start card, or 'stop'
  private busy = false
  private enabled = true
  private generation = 0
  private rec: { id: string; snoozeUntil: number; missingSince?: number; seen: boolean } | null = null

  /** call apps on the mic at the last look before recording: a recording started from the card belongs to that call */
  private idleMic = new Set<string>()
  private idleCall: { app: string; at: number } | null = null
  /** a recording was going at the last look */
  private wasRecording = false
  /**
   * The calls already offered, by app, with when the app last held the mic. Zoom lets go of the mic for a moment when a
   * headset changes or someone toggles mute, and the calendar event can end while the call goes on: none of that is a
   * new call. A call is over only after NEW_CALL_MS off the mic, so each call gets one offer, never a stream of them.
   */
  private calls = new Map<string, { last: number; key: string; at: number }>()
  private shownApp: string | null = null

  constructor(private d: WatchDeps) {}

  setDetectionEnabled(on: boolean) {
    if (this.enabled === on) return
    this.enabled = on
    this.generation++
    if (on) return
    this.d.hide()
    this.cleared()
    this.shownApp = null
    this.idleCall = null
    this.wasRecording = false
    this.idleMic.clear()
    this.dismissed.clear()
  }

  /** the person closed the start card */
  dismiss(key: string) { this.dismissed.add(key); this.shown = null }
  /** "Keep going": retry after the snooze. */
  keepGoing() { if (this.rec) this.rec.snoozeUntil = this.d.now() + SNOOZE; this.shown = null }
  /** Closing the prompt defers it just like Keep going. */
  dismissStop() { this.keepGoing() }
  /** the card went away by an action, or a recording started or stopped (a resumed note is watched afresh); a recording
   *  closes its call, even one too short for a look to see, so the next call gets its own offer */
  cleared() { if (this.shown === 'stop') this.d.hide(); this.shown = null; this.rec = null; this.calls.clear() }

  /** someone is on a call now: recording, or a call app on the mic (card closed or never clicked) */
  onCall(): boolean { return !!this.d.active() || this.idleMic.size > 0 }

  async tick(): Promise<void> {
    if ((!this.enabled && !this.d.active()) || this.busy) return
    const generation = this.generation
    this.busy = true
    try {
      const now = this.d.now()
      const reading = this.enabled ? await this.d.read(now).catch(() => null) : null
      if (generation !== this.generation) return
      const rec = this.d.active()
      if (rec) this.recording(rec, reading, this.d.now())
      else if (reading) this.idle({ ...reading, recording: false }, now, this.wasRecording)
      this.wasRecording = !!rec
    } finally { this.busy = false }
  }

  private idle(s: Signals, now: number, justStopped = false) {
    this.rec = null
    // the recording just ended while its call app still holds the mic (Finish in Molva, then Zoom closes a few seconds
    // later): that call is done, as if its card were closed. It is forgiven once the app lets go of the mic, as below.
    // A recording ending closes its call: once the app lets go of the mic, the next call is new (back-to-back meetings)
    if (justStopped) this.calls.clear()
    if (justStopped) {
      for (let p = decide(s, now, this.dismissed); p; p = decide(s, now, this.dismissed)) {
        this.dismissed.add(p.key)
      }
    }
    this.idleMic = new Set(s.micApps.flatMap((m) => callAppName(m.bundleId, s.runningApps) ?? []))
    const call = decide(s, now, new Set())
    this.idleCall = call?.app ? { app: call.app, at: now } : null
    for (const a of this.idleMic) { const c = this.calls.get(a); if (c) c.last = now }
    for (const [a, c] of this.calls) if (now - c.last >= NEW_CALL_MS) this.calls.delete(a)
    // a call app whose call is over (off the mic long enough) is a new call next time
    for (const k of [...this.dismissed]) {
      const app = k.startsWith('app:') ? callAppName(k.slice(4)) : undefined
      if (app !== undefined && !this.idleMic.has(app ?? '') && !this.calls.has(app ?? '')) this.dismissed.delete(k)
    }
    let p = this.d.ready && !this.d.ready() ? null : decide(s, now, this.dismissed)
    // this call was offered already: under another key (its event ended) or after a moment off the mic. A different
    // calendar meeting that starts after that offer is the next meeting, though: it gets its own.
    const before = p && this.calls.get(p.app ?? p.key)
    if (p && before && this.shown !== p.key && !(p.event && p.key !== before.key && p.event.start > before.at)) p = null
    if (!p) {
      // a card stays up through a blip; it goes when its call is over
      if (this.shown && !(this.shownApp && this.calls.has(this.shownApp))) { this.shown = null; this.shownApp = null; this.d.hide() }
      return
    }
    if (this.shown === p.key) return
    this.shown = p.key
    this.shownApp = p.app ?? p.key
    this.calls.set(p.app ?? p.key, { last: now, key: p.key, at: now })
    console.info(`CALL offer app=${p.app} mic=${s.micApps.filter(m => callAppName(m.bundleId, s.runningApps) === p.app).map(m => m.bundleId).join(',')}`)
    this.d.offer(p)
  }

  private recording(m: Meeting, s: Reading | null, now: number) {
    const starting = this.rec?.id !== m.id
    const recent = starting && this.idleCall && now - this.idleCall.at <= 6000 ? this.idleCall.app : null
    const observed = s && !m.app ? decide({ ...s, recording: false }, now, new Set())?.app : null
    if (!m.app && (observed || recent)) {
      m = this.d.bindApp(m.id, (observed || recent)!) ?? m
      if (m.app) console.info(`CALL bind meeting=${m.id} app=${m.app} via=${observed ? 'mic' : 'recent-mic'}`)
    } else if (starting) console.info(`CALL watch meeting=${m.id} app=${m.app ?? 'none'}`)
    if (starting) {
      this.rec = { id: m.id, snoozeUntil: 0, seen: false }
      this.idleCall = null; this.idleMic.clear()
      if (this.shown !== 'stop') this.shown = null
    }
    const r = this.rec!
    const onMic = m.app && s?.micApps.some(a => callAppName(a.bundleId, s.runningApps) === m.app)
    if (onMic) r.seen = true
    if (r.seen && m.app && s?.checkedApp === m.app && s.appRunning === false && !onMic) r.missingSince ??= now
    else r.missingSince = undefined
    const win = m.app ? this.d.callWindow?.(m.id) ?? null : null
    const goneMs = win?.goneMs ?? 0
    const byWindow = windowGone(goneMs)
    const byProcess = r.missingSince !== undefined && now - r.missingSince >= 30_000
    const eventEnded = !!m.eventId && m.eventEndedAt != null && now >= m.eventEndedAt
    const over = (this.d.endReminderEnabled?.() ?? true) && (byWindow || byProcess || eventEnded)
    if (over && now >= r.snoozeUntil) {
      r.snoozeUntil = now + SNOOZE
      console.info(`CALL stop-card meeting=${m.id} app=${m.app ?? 'none'} reason=${byWindow ? 'window-gone' : byProcess ? 'process-gone' : 'calendar-ended'}`)
      this.shown = 'stop'; this.d.askStop(m)
    }
    else if (!over && this.shown === 'stop') { this.shown = null; this.d.hide() }
  }
}
