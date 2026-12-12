/**
 * М-1: the mask's window API, window.yogurt.mask (preload/index.ts → main here). М-2 builds the interface on it:
 * the settings section, the first-run dialog, the review screen and the menu items. The sender is the main window
 * only, the way share.ts and granolaIpc.ts check it, and every argument is checked the way ipcArgs.ts does.
 *
 * The text is always built here in the main process, from what the store holds — the window only ever sends ids
 * and decisions — and everything the code table holds stays here: only the review model of one meeting
 * (prepare, mark, decide) and the text the person asked to restore (unmaskClipboard, unmaskText) cross the bridge.
 * Logs and errors carry counters only, never a name or a word.
 *
 * API (types in shared/mask/api.ts, exposed as window.yogurt.mask):
 *
 *   mask.status() → MaskStatus
 *     { available: safeStorage is there, enabled, introAccepted, introVersion, settings (the mask's own: the code
 *     language, sums visible, doubtful ask|cut, the keep-words), languages (languages a names.<id>.json dictionary
 *     exists for), counts { people, companies, contacts, places, amounts, other, cutLines, attention }, unavailable }
 *     counts are numbers only; keep-words are the person's own list, not names from meetings.
 *
 *   mask.acceptIntro(version: number) → { ok: true } | { ok: false, error: 'invalid' }
 *     Records that the first-run dialog with its four caveats was accepted at this version. Enabling the mask
 *     (below) is refused until it has been (settings.ts: MASK_INTRO_VERSION).
 *
 *   mask.setSettings(patch: Partial<{ enabled: boolean; codeLanguage: 'app' | string; showAmounts: boolean;
 *                                doubtful: 'ask' | 'cut' }>) → MaskSettingsResult
 *     enabled: true is refused with error 'intro' while the intro is not accepted, and with 'keychain' when this
 *     computer cannot seal the table (no safeStorage, or Linux's basic_text fallback). codeLanguage is 'app' or a
 *     locale Molva knows; anything else is 'invalid'.
 *
 *   mask.addKeepWord(word) / mask.removeKeepWord(word) → MaskSettingsResult
 *     The person's own words that are never hidden. Kept on this computer only, never in a backup.
 *
 *   mask.prepare(meetingId, what: 'summary'|'notes'|'transcript'|'markdown', side?: 'mine'|'enhanced')
 *     → MaskPrepareResult
 *     The review screen's model: findings (id, category, the word — locally shown —, the code, the source, the
 *     count, doubtful, highlightOnly, the check that flagged it, any decision), grouped by category; a before/after
 *     preview of the changed lines; pending (open questions: copy and export are refused while any remain, except
 *     in 'cut' mode, where such lines are cut whole and counted); and the counts. Requires maskEnabled.
 *     'markdown' is the whole exported file (title, people, notes, transcript); 'summary' and 'notes' are the
 *     notes alone as the clipboard gets them; 'transcript' the lines with their speaker labels.
 *
 *   mask.mark(meetingId, text: string, category: 'people'|'company'|'place'|'contact'|'amount'|'other',
 *             what?, side?) → MaskPrepareResult
 *     A manual mark: those exact words are hidden under that category. Stored encrypted with the meeting.
 *     The returned model is for `what` (summary by default), like prepare.
 *
 *   mask.decide(meetingId, findingId: string, 'hide'|'keep'|'brand', what?, side?) → MaskPrepareResult
 *     The answer to an open question: hide replaces the word with its code, keep leaves it (and closes the
 *     question), brand says it is a brand and also closes it. Both stored encrypted with the meeting.
 *
 *   mask.copy(meetingId, what: 'summary'|'notes'|'transcript', side?, decisions?: MaskDecisionsPatch)
 *     → MaskCopyResult
 *     Builds the text here and puts it on the clipboard (text/plain; the credit line follows the Include credit
 *     setting). Refused with { error:'undecided', pending } while questions are open; { error:'keychain' } when the
 *     table cannot be sealed; { error:'disabled' } when the mask is off (the ordinary share:copy still works then).
 *     Returns the numbers-only summary line. The decisions patch joins what is stored; it is not written here.
 *
 *   mask.save(meetingId, side?, decisions?: MaskDecisionsPatch) → MaskSaveResult
 *     The Markdown export with the mask on, through the same save dialog and staging as share:save (tests name the
 *     file with YOGURT_EXPORT_PATH), the file name marked «(маска)» / "(masked)". Refusals as copy, plus
 *     'cancelled' when the save dialog was.
 *
 *   mask.unmaskClipboard() → MaskUnmaskClipboardResult
 *     Reads the clipboard, puts the real names back into the codes it finds, and puts the result back on the
 *     clipboard. { restored, unknownCodes (codes the table does not know — possibly the AI's own), unavailable }.
 *     Codes that cannot be restored stay as they are.
 *
 *   mask.unmaskText(text: string) → MaskUnmaskTextResult
 *     The "Вернуть имена" dialog: the pasted answer with the names back, to read and copy with names.
 *
 *   mask.table() → MaskTableResult
 *     The read-only code table view in Settings: one row per entity (the code in the person's code language,
 *     its group, the value it stands for), plus how many rows are sealed shut. Asked for only by the person's
 *     own click on «Открыть»; nothing of it is logged.
 */
import { app, clipboard, dialog, ipcMain, safeStorage, type BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import { mkdtemp, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { MaskStore } from './store'
import { isId } from '../ipcArgs'
import { isFake } from '../paths'
import { fileNameFor, toMarkdownFile, toPlainText, transcriptClipboard } from '../../shared/exportNotes'
import { isLocale, t } from '../../shared/i18n'
import { productName, projectWebsite } from '../../shared/project'
import { dictionaryLanguages } from '../../shared/mask/dictionaries'
import { categoryOfKind, codeOf } from '../../shared/mask/codes'
import { Masker, type MaskCategory, type MaskDecisions, type MaskLine, type MaskResult, type MeetingFacts } from '../../shared/mask/mask'
import { unmaskText } from '../../shared/mask/unmask'
import { loadSettings, MASK_INTRO_VERSION, maskCodeLanguageOf, maskDoubtfulOf, maskIntroNeeded, maskShowAmountsOf, updateSettings, type Settings } from '../settings'
import type { Segment, Store } from '../store'
import type { MaskCopyResult, MaskDecisionsPatch, MaskPrepare, MaskPrepareResult, MaskSaveResult, MaskSettingsResult, MaskSide, MaskStatus, MaskTableResult, MaskUnmaskClipboardResult, MaskUnmaskTextResult, MaskWhat } from '../../shared/mask/api'

/** whisper's language names for the languages a mask dictionary might exist for */
const WHISPER_LANGUAGES: Record<string, string> = {
  russian: 'ru', english: 'en', ukrainian: 'uk', german: 'de', french: 'fr', spanish: 'es', italian: 'it',
  portuguese: 'pt', polish: 'pl', kazakh: 'kk', turkish: 'tr', belarusian: 'be', armenian: 'hy', azerbaijani: 'az',
}

const siteName = new URL(projectWebsite).hostname
const PREVIEW_LINES = 60
const isWhat = (x: unknown): x is MaskWhat => x === 'summary' || x === 'notes' || x === 'transcript' || x === 'markdown'
const isCategory = (x: unknown): x is MaskCategory => x === 'people' || x === 'company' || x === 'place' || x === 'contact' || x === 'amount' || x === 'other'
const isDecisionsPatch = (x: unknown): x is MaskDecisionsPatch => {
  if (x == null || typeof x !== 'object') return false
  const p = x as Record<string, unknown>
  return ['hide', 'keep', 'brand'].every((k) => p[k] === undefined || (Array.isArray(p[k]) && (p[k] as unknown[]).every((v) => typeof v === 'string' && v.length <= 100)))
}

export function hookMask(d: { store: Store; settingsFile: string; window: () => BrowserWindow | undefined; locale: () => string; includeRecordingCredit: () => boolean }) {
  let opened: MaskStore | undefined
  const settings = () => loadSettings(d.settingsFile)
  /** sealing needs the system keychain; a Linux basic_text table is readable at a glance, so the mask stays off */
  const available = () => safeStorage.isEncryptionAvailable() && !(process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')
  const seal = (plain: string) => safeStorage.encryptString(plain).toString('base64')
  const openSealed = (sealed: string) => safeStorage.decryptString(Buffer.from(sealed, 'base64'))
  const maskStore = () => opened ??= new MaskStore(d.store.db, seal, openSealed)

  const handle = (channel: string, action: (arg: unknown[]) => unknown) => {
    ipcMain.handle('mask:' + channel, (e: IpcMainInvokeEvent, ...args: unknown[]) => {
      if (!d.window() || d.window()!.isDestroyed() || d.window()!.webContents !== e.sender || e.senderFrame !== e.sender.mainFrame) return
      return action(args)
    })
  }

  const status = (): MaskStatus => {
    const s = settings()
    const store = available() ? maskStore() : undefined
    return {
      available: available(),
      enabled: s.maskEnabled === true && available(),
      introAccepted: !maskIntroNeeded(s),
      introVersion: MASK_INTRO_VERSION,
      settings: {
        codeLanguage: s.maskCodeLanguage ?? 'app',
        showAmounts: maskShowAmountsOf(s),
        doubtful: maskDoubtfulOf(s),
        keepWords: s.maskKeepWords ?? [],
      },
      languages: dictionaryLanguages(),
      counts: store ? store.counts() : { people: 0, companies: 0, contacts: 0, places: 0, amounts: 0, other: 0, cutLines: 0, attention: 0 },
      unavailable: store ? store.unavailableCount() : 0,
    }
  }

  const settingsResult = (): MaskSettingsResult => ({ ok: true, status: status() })

  handle('status', () => status())
  handle('accept-intro', ([version]) => {
    if (typeof version !== 'number' || !Number.isInteger(version) || version <= 0) return { ok: false, error: 'invalid' }
    updateSettings(d.settingsFile, { maskIntroAccepted: { version, at: Date.now() } })
    return { ok: true }
  })
  handle('set-settings', ([patch]) => {
    if (patch == null || typeof patch !== 'object') return { ok: false, error: 'invalid' } as MaskSettingsResult
    const p = patch as Record<string, unknown>
    const s = settings()
    const next: Partial<Settings> = {}
    if ('enabled' in p) {
      if (p.enabled !== true && p.enabled !== false) return { ok: false, error: 'invalid' } as MaskSettingsResult
      if (p.enabled && maskIntroNeeded(s)) return { ok: false, error: 'intro' } as MaskSettingsResult
      if (p.enabled && !available()) return { ok: false, error: 'keychain' } as MaskSettingsResult
      next.maskEnabled = p.enabled
    }
    if ('codeLanguage' in p) {
      if (p.codeLanguage !== 'app' && !isLocale(p.codeLanguage)) return { ok: false, error: 'invalid' } as MaskSettingsResult
      next.maskCodeLanguage = p.codeLanguage as string
    }
    if ('showAmounts' in p) {
      if (typeof p.showAmounts !== 'boolean') return { ok: false, error: 'invalid' } as MaskSettingsResult
      next.maskShowAmounts = p.showAmounts
    }
    if ('doubtful' in p) {
      if (p.doubtful !== 'ask' && p.doubtful !== 'cut') return { ok: false, error: 'invalid' } as MaskSettingsResult
      next.maskDoubtful = p.doubtful
    }
    if (Object.keys(next).length) updateSettings(d.settingsFile, next)
    return settingsResult()
  })
  const keepWord = (apply: (words: string[], word: string) => string[]) => ([word]: unknown[]) => {
    const clean = typeof word === 'string' ? word.replace(/\s+/g, ' ').trim().slice(0, 100) : ''
    if (!clean) return { ok: false, error: 'invalid' } as MaskSettingsResult
    updateSettings(d.settingsFile, { maskKeepWords: apply(settings().maskKeepWords ?? [], clean) })
    return settingsResult()
  }
  handle('add-keep-word', keepWord((words, word) => [...new Set([...words, word])]))
  handle('remove-keep-word', keepWord((words, word) => words.filter((w) => w !== word)))

  /** the meeting's language: what whisper heard, the picked spoken language, or the interface's */
  const languageOf = (meetingLanguage: string | null): string => {
    if (meetingLanguage && WHISPER_LANGUAGES[meetingLanguage]) return WHISPER_LANGUAGES[meetingLanguage]
    const spoken = settings().spoken
    if (typeof spoken === 'string' && spoken !== 'multi') return spoken
    return d.locale().split('-')[0].toLowerCase()
  }

/** one mask run's outcome: either the meeting is not there, or the masked pieces with everything counted */
  type MaskRun = { error: 'missing' } | { store: MaskStore; summary: MaskResult; segments: Segment[]; text: string }

  /** one mask run over one meeting's text; every part shares one Masker, so their codes agree */
  const runMask = (s: Settings, meetingId: string, what: MaskWhat, side: MaskSide, decisions: MaskDecisions): MaskRun => {
    const m = d.store.meeting(meetingId)
    if (!m) return { error: 'missing' as const }
    const store = maskStore()
    const language = languageOf(m.language)
    const speakers = [...new Set(d.store.segments(meetingId).map((x) => x.speaker).filter((x): x is string => !!x && x !== 'me'))]
    const facts: MeetingFacts = {
      title: m.title,
      attendees: m.attendees.map((a) => ({ name: a.name, email: a.email })),
      myName: s.myName ?? '',
      people: d.store.searchPeople().map((p) => ({ name: p.name, email: p.email })),
      speakers,
    }
    const masker = new Masker({
      facts,
      options: {
        language, codeLanguage: maskCodeLanguageOf(s, d.locale()),
        showAmounts: maskShowAmountsOf(s), doubtful: maskDoubtfulOf(s), keepWords: s.maskKeepWords ?? [],
      },
      resolver: store.resolve, decisions,
    })
    const segments = d.store.segments(meetingId)
    // each part's result carries the whole run's findings and counts (the Masker accumulates)
    if (what === 'transcript') {
      const masked = masker.transcript(segments.map((x): MaskLine => ({ speaker: x.speaker, text: x.text })))
      return { store, summary: trimmed(masked), segments: maskedSegments(segments, masked.lines), text: '' }
    }
    if (what === 'markdown') {
      const title = masker.text(m.title).text
      const people = m.attendees.map((a) => ({ name: masker.text(a.name).text, email: null }))
      const notes = d.store.notes(meetingId)
      const md = side === 'enhanced' && notes.enhanced != null ? notes.enhanced : notes.mine
      const notesMd = masker.text(md).text
      const transcript = masker.transcript(segments.map((x): MaskLine => ({ speaker: x.speaker, text: x.text })))
      const file = toMarkdownFile({ ...m, title, attendees: people }, notesMd, maskedSegments(segments, transcript.lines), d.includeRecordingCredit())
      return { store, summary: trimmed(transcript), segments: [] as Segment[], text: file }
    }
    const notes = d.store.notes(meetingId)
    const md = side === 'enhanced' && notes.enhanced != null ? notes.enhanced : notes.mine
    const masked = masker.text(toPlainText(md))
    return { store, summary: trimmed(masked), segments: [] as Segment[], text: masked.text }
  }

  /** the last of a run's parts is the whole run; the preview is capped so the model stays small */
  const trimmed = (part: MaskResult): MaskResult => ({ ...part, preview: part.preview.slice(0, PREVIEW_LINES) })

  const prepareModel = (meetingId: string, what: MaskWhat, side: MaskSide, run: MaskRun): MaskPrepareResult => {
    if ('error' in run) return { ok: false, error: run.error }
    const categories: MaskCategory[] = ['people', 'company', 'place', 'contact', 'amount', 'other']
    const pending = run.summary.findings.filter((f) => f.doubtful && !f.decision).length
    const model: MaskPrepare = {
      meetingId, what, side,
      groups: categories.map((category) => ({ category, findings: run.summary.findings.filter((f) => f.category === category).map((f) => f.id) })),
      findings: run.summary.findings, preview: run.summary.preview, pending, counts: run.summary.counts,
    }
    run.store.linkToMeeting(meetingId, run.summary.findings.filter((f) => f.id.startsWith('e:')).map((f) => f.id.slice(2)))
    return { ok: true, prepare: model }
  }

  /** the stored decisions joined with any fresh ones the window sends */
  const mergedDecisions = (meetingId: string, patch?: MaskDecisionsPatch): MaskDecisions => {
    const saved = maskStore().decisions(meetingId)
    return {
      hide: [...new Set([...saved.hide, ...(patch?.hide ?? [])])],
      keep: [...new Set([...saved.keep, ...(patch?.keep ?? [])])],
      brand: [...new Set([...saved.brand, ...(patch?.brand ?? [])])],
      marks: saved.marks,
    }
  }

  const prepareFor = (meetingId: unknown, what: unknown, side: unknown): MaskPrepareResult | { ok: false; error: 'invalid' | 'disabled' | 'keychain' } => {
    if (!isId(meetingId) || !isWhat(what)) return { ok: false, error: 'invalid' }
    if (settings().maskEnabled !== true) return { ok: false, error: 'disabled' }
    if (!available()) return { ok: false, error: 'keychain' }
    const chosen: MaskSide = side === 'enhanced' ? 'enhanced' : 'mine'
    const run = runMask(settings(), meetingId, what, chosen, maskStore().decisions(meetingId))
    return prepareModel(meetingId, what, chosen, run)
  }

  handle('prepare', (args) => prepareFor(args[0], args[1], args[2]))

  handle('mark', ([meetingId, text, category, what, side]) => {
    if (typeof text !== 'string' || !text.trim() || text.length > 300 || !isCategory(category)) return { ok: false, error: 'invalid' }
    if (settings().maskEnabled !== true) return { ok: false, error: 'disabled' }
    if (!available()) return { ok: false, error: 'keychain' }
    const store = maskStore()
    const decisions = store.decisions(String(meetingId))
    if (!decisions.marks.some((m) => m.text === text.trim())) decisions.marks.push({ text: text.trim(), category })
    store.saveDecisions(String(meetingId), decisions)
    return prepareFor(meetingId, isWhat(what) ? what : 'summary', side)
  })

  handle('decide', ([meetingId, findingId, decision, what, side]) => {
    if (typeof findingId !== 'string' || !findingId.length || findingId.length > 100 || (decision !== 'hide' && decision !== 'keep' && decision !== 'brand')) return { ok: false, error: 'invalid' }
    if (settings().maskEnabled !== true) return { ok: false, error: 'disabled' }
    if (!available()) return { ok: false, error: 'keychain' }
    const store = maskStore()
    const decisions = store.decisions(String(meetingId))
    decisions.hide = decisions.hide.filter((x) => x !== findingId)
    decisions.keep = decisions.keep.filter((x) => x !== findingId)
    decisions.brand = decisions.brand.filter((x) => x !== findingId)
    decisions[decision].push(findingId)
    store.saveDecisions(String(meetingId), decisions)
    return prepareFor(meetingId, isWhat(what) ? what : 'summary', side)
  })

  const summaryLine = (counts: { people: number; companies: number; contacts: number; cutLines: number; attention: number }): string =>
    t('Hidden: {people} people, {companies} companies, {contacts} contacts · {cut} lines cut · {attention} need attention', counts)

  handle('copy', async ([meetingId, what, side, decisions]) => {
    if (!isId(meetingId) || !isWhat(what) || what === 'markdown') return { ok: false, error: 'invalid' } satisfies MaskCopyResult
    const s = settings()
    if (s.maskEnabled !== true) return { ok: false, error: 'disabled' } satisfies MaskCopyResult
    if (!available()) return { ok: false, error: 'keychain' } satisfies MaskCopyResult
    const chosen: MaskSide = side === 'enhanced' ? 'enhanced' : 'mine'
    const run = runMask(s, meetingId, what, chosen, mergedDecisions(meetingId, isDecisionsPatch(decisions) ? decisions : undefined))
    if ('error' in run) return { ok: false, error: run.error } satisfies MaskCopyResult
    const pending = run.summary.findings.filter((f) => f.doubtful && !f.decision).length
    if (pending) return { ok: false, error: 'undecided', pending } satisfies MaskCopyResult
    run.store.linkToMeeting(meetingId, run.summary.findings.filter((f) => f.id.startsWith('e:')).map((f) => f.id.slice(2)))
    try {
      let text = what === 'transcript' ? transcriptClipboard(run.segments).text : run.text ?? ''
      if (!text.trim()) return { ok: false, error: 'nothing' } satisfies MaskCopyResult
      if (d.includeRecordingCredit() && what !== 'transcript') text = `${text.trim()}\n\n${creditLine()}`
      await clipboard.writeText(text)
      return { ok: true, summary: summaryLine(run.summary.counts), counts: run.summary.counts } satisfies MaskCopyResult
    } catch (err) {
      console.error('masked copy failed', (err as Error).name)
      return { ok: false, error: 'failed' } satisfies MaskCopyResult
    }
  })

  handle('save', async ([meetingId, side, decisions]) => {
    if (!isId(meetingId)) return { ok: false, error: 'invalid' } satisfies MaskSaveResult
    const s = settings()
    if (s.maskEnabled !== true) return { ok: false, error: 'disabled' } satisfies MaskSaveResult
    if (!available()) return { ok: false, error: 'keychain' } satisfies MaskSaveResult
    const chosen: MaskSide = side === 'enhanced' ? 'enhanced' : 'mine'
    const run = runMask(s, meetingId, 'markdown', chosen, mergedDecisions(meetingId, isDecisionsPatch(decisions) ? decisions : undefined))
    if ('error' in run) return { ok: false, error: run.error } satisfies MaskSaveResult
    const pending = run.summary.findings.filter((f) => f.doubtful && !f.decision).length
    if (pending) return { ok: false, error: 'undecided', pending } satisfies MaskSaveResult
    run.store.linkToMeeting(meetingId, run.summary.findings.filter((f) => f.id.startsWith('e:')).map((f) => f.id.slice(2)))
    const m = d.store.meeting(meetingId)!
    // tests name the file themselves; people get the Mac's save panel
    let path: string | undefined = isFake() ? process.env.YOGURT_EXPORT_PATH : undefined
    if (!path) {
      const opts = { title: t('Export Markdown'), defaultPath: join(app.getPath('documents'), maskedFileName(fileNameFor(m.title, m.startedAt))), filters: [{ name: 'Markdown', extensions: ['md'] }] }
      const win = d.window()
      const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
      if (r.canceled || !r.filePath) return { ok: false, error: 'cancelled' } satisfies MaskSaveResult
      path = r.filePath
    }
    let staging: string | undefined
    try {
      // Stage on the destination's filesystem: a failed write must not truncate an earlier export.
      staging = await mkdtemp(join(dirname(path), '.yogurt-export-'))
      const file = join(staging, 'notes.md')
      await writeFile(file, run.text ?? '', 'utf8')
      await rename(file, path)
      return { ok: true, saved: true, summary: summaryLine(run.summary.counts), counts: run.summary.counts } satisfies MaskSaveResult
    } catch (err) {
      console.error('masked export failed', (err as Error).name)
      return { ok: false, error: 'failed' } satisfies MaskSaveResult
    } finally {
      if (staging) await rm(staging, { recursive: true, force: true }).catch((err) => console.warn('export cleanup failed', (err as Error).name))
    }
  })

  handle('unmask-clipboard', async () => {
    if (!available()) return { ok: false, error: 'keychain' } satisfies MaskUnmaskClipboardResult
    maskStore().reload()
    const text = await clipboard.readText()
    if (!text.trim()) return { ok: true, restored: 0, unknownCodes: [], unavailable: 0 } satisfies MaskUnmaskClipboardResult
    const result = unmaskText(text, maskStore().lookup)
    if (result.restored) clipboard.writeText(result.text)
    return { ok: true, restored: result.restored, unknownCodes: result.unknownCodes, unavailable: result.unavailable } satisfies MaskUnmaskClipboardResult
  })

  handle('unmask-text', ([text]) => {
    if (typeof text !== 'string' || text.length > 500_000) return { ok: false, error: 'invalid' } satisfies MaskUnmaskTextResult
    if (!available()) return { ok: false, error: 'keychain' } satisfies MaskUnmaskTextResult
    maskStore().reload()
    const result = unmaskText(text, maskStore().lookup)
    return { ok: true, text: result.text, restored: result.restored, unknownCodes: result.unknownCodes, unavailable: result.unavailable } satisfies MaskUnmaskTextResult
  })

  /** the read-only code table for Settings: asked for only by the person's own click, never logged */
  handle('table', () => {
    if (!available()) return { ok: false, error: 'keychain' } satisfies MaskTableResult
    maskStore().reload()
    const codeLanguage = maskCodeLanguageOf(settings(), d.locale())
    const entries = maskStore().list().map((e) => ({ code: codeOf(e.kind, e.number, codeLanguage), category: categoryOfKind(e.kind), value: e.value }))
    return { ok: true, entries, unavailable: maskStore().unavailableCount() } satisfies MaskTableResult
  })
}

const creditLine = (): string => `${t('Recorded with {app}', { app: productName })} · ${siteName}`

/** the file name people get says the copy is masked */
function maskedFileName(name: string): string {
  const marked = t('(masked)')
  return /\.md$/i.test(name) ? name.replace(/\.md$/i, ` ${marked}.md`) : `${name} ${marked}.md`
}

/** the transcript lines with their masked words and speaker labels, back in Segment shape */
function maskedSegments(segments: Segment[], lines: MaskLine[]): Segment[] {
  return segments.map((s, i) => ({ ...s, text: lines[i]?.text ?? s.text, speaker: (lines[i]?.speaker ?? s.speaker) as Segment['speaker'] }))
}
