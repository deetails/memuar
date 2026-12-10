import { msg } from './i18n'
import type { Settings } from '../main/settings'

/**
 * The product tour: a few short cards about what Molva does, shown once after the first run and again from the
 * menu. The texts live in the locale tables (English is the key) and are translated where they are shown.
 */

/** One card: a headline and a sentence about what Molva does. */
export type TourCard = { id: string; title: string; text: string }

/**
 * The templates card (4b) appears only once custom meeting templates are in this build (iteration Ш). Until then
 * the plain notes card (4a) is shown, and nothing promises templates.
 */
export const templatesInBuild = false

const cards = (templates: boolean): TourCard[] => [
  {
    id: 'local',
    title: msg('By default, everything stays on this computer'),
    text: msg('Memuar records meetings and writes notes on your computer. No bot joins the call. Recordings and transcripts are not sent anywhere.'),
  },
  {
    id: 'record',
    title: msg('How to start a recording'),
    text: msg("Press the record button, or allow a reminder when a call starts. Memuar records your microphone and the call's sound, not the screen. You can also upload a recording later."),
  },
  {
    id: 'text',
    title: msg('Text during and after the meeting'),
    text: msg('You see a live transcript during the call. After the meeting, Russian speech is transcribed again with GigaAM, which makes fewer mistakes in Russian. Until that model is downloaded, Memuar uses the usual transcription.'),
  },
  templates
    ? {
        id: 'notes',
        title: msg('Notes and templates'),
        text: msg("After the meeting, Memuar writes a summary on this computer. You can pick a template — a built-in one or your own — including by the meeting's title."),
      }
    : {
        id: 'notes',
        title: msg('Notes on this computer'),
        text: msg('After the meeting, Memuar writes a summary on this computer, with a local model. You can rewrite the notes.'),
      },
  {
    id: 'search',
    title: msg('Search and questions'),
    text: msg('You can find a meeting by its text in the library. In Ask, you can ask about one meeting or several at once. Answers are computed on this computer.'),
  },
  {
    id: 'settings',
    title: msg('Settings'),
    text: msg('Spoken language, GigaAM and the other options are in Settings. You can open this tour again from the help menu.'),
  },
]

/** The cards of this build: the tour without templates right now. */
export const tourCards = (): TourCard[] => cards(templatesInBuild)

/** The tour shows once, after the first run is done, unless the person already saw it. */
export const tourShown = (o: { firstRunDone: boolean; seen?: boolean }): boolean =>
  o.firstRunDone && o.seen !== true

/** Whether settings.json holds the flag (its absence and `false` both mean "not yet"). */
export const tourSeen = (s: Settings): boolean => s.tourSeen === true
