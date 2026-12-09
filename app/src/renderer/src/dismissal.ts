/**
 * A click away, Escape or a lost focus is not an answer: the dialog is only dismissed, so a question behind it stays
 * pending and is asked again the next time the window opens. The close button and an imperative close answer.
 */
export const isDismissal = (reason: string | undefined) => reason === 'outside-press' || reason === 'escape-key' || reason === 'focus-out'
