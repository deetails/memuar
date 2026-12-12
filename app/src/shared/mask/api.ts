/**
 * The shapes the mask's window API passes between main and the renderer (М-2 builds the interface on them).
 * Nothing here carries a real name except one meeting's review model and the restored text the person asked for:
 * counts are always numbers, findings carry their id, category, source and count. The full API is documented at
 * the top of main/mask/ipc.ts.
 */
import type { MaskCategory, MaskCounts, Finding } from './mask'

/** which part of the meeting is being prepared or copied */
export type MaskWhat = 'summary' | 'notes' | 'transcript' | 'markdown'
/** which notes side: the enhanced summary or the person's own notes */
export type MaskSide = 'mine' | 'enhanced'

export type MaskSettings = {
  /** 'app' (the interface's language) or a language id: the words the codes are written in */
  codeLanguage: string
  /** sums stay visible unless this is off */
  showAmounts: boolean
  /** ask about doubtful lines (the default) or cut them whole */
  doubtful: 'ask' | 'cut'
  /** the person's own words that are never hidden */
  keepWords: string[]
}

export type MaskStatus = {
  /** safeStorage is there: the table can be sealed with the system keychain */
  available: boolean
  enabled: boolean
  introAccepted: boolean
  /** the intro version that is current, for the first-run dialog */
  introVersion: number
  settings: MaskSettings
  /** languages a names.<id>.json dictionary exists for */
  languages: string[]
  /** how many entities the table holds: numbers only */
  counts: MaskCounts
  /** entities that no longer open (a database restored on another computer) */
  unavailable: number
}

export type MaskSettingsResult = { ok: true; status: MaskStatus } | { ok: false; error: 'intro' | 'keychain' | 'invalid' }

/** a finding as the review screen sees it: the value is this meeting's own text, shown locally only */
export type MaskFindingView = Omit<Finding, 'value'> & { value: string }

export type MaskPrepare = {
  meetingId: string
  what: MaskWhat
  side: MaskSide
  /** findings grouped the way the review screen shows them */
  groups: Array<{ category: MaskCategory; findings: string[] }>
  findings: MaskFindingView[]
  /** changed lines before and after, for the preview panes */
  preview: Array<{ source: string; masked: string }>
  /** open questions: while any remain, copy and export are refused */
  pending: number
  counts: MaskCounts
}

export type MaskPrepareResult = { ok: true; prepare: MaskPrepare } | { ok: false; error: 'disabled' | 'keychain' | 'missing' | 'invalid' }

export type MaskDecisionsPatch = { hide?: string[]; keep?: string[]; brand?: string[] }

/** only the numbers, for the line the person sees after a copy or export */
export type MaskCopyResult = { ok: true; summary: string; counts: MaskCounts } | { ok: false; error: 'disabled' | 'keychain' | 'missing' | 'invalid' | 'undecided' | 'nothing' | 'failed'; pending?: number }
export type MaskSaveResult = { ok: true; saved: true; summary: string; counts: MaskCounts } | { ok: false; error: 'disabled' | 'keychain' | 'missing' | 'invalid' | 'undecided' | 'cancelled' | 'failed'; pending?: number }

export type MaskUnmaskClipboardResult = { ok: true; restored: number; unknownCodes: string[]; unavailable: number } | { ok: false; error: 'keychain' }
export type MaskUnmaskTextResult = { ok: true; text: string; restored: number; unknownCodes: string[]; unavailable: number } | { ok: false; error: 'keychain' | 'invalid' }

/** one row of the read-only code table view: the code as the person reads it, and the value it stands for */
export type MaskTableEntry = { code: string; category: MaskCategory; value: string }
export type MaskTableResult = { ok: true; entries: MaskTableEntry[]; unavailable: number } | { ok: false; error: 'keychain' }
