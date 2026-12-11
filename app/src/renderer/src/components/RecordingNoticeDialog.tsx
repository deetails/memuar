import { useState } from 'react'
import { t } from '../../../shared/i18n'
import { productName } from '../../../shared/project'
import { Checkbox } from './Checkbox'
import { Modal, ModalClose } from './Modal'

export function recordingRulesText() {
  return t('{app} records your microphone and call audio without a bot joining the meeting, so other people may not know they are being recorded. In many countries and US states you need everyone\'s consent to record, and their permission to share the recording. Tell participants in advance; {app} has a ready-made message for participants. You are responsible for recording lawfully. The developer has no access to your recordings: by default, everything stays on your computer.', { app: productName })
}

/** The same rules as recordingRulesText, cut into the three paragraphs the onboarding screen shows */
export function recordingRulesParagraphs() {
  return [
    t('{app} records your microphone and call audio without a bot joining the meeting, so other people may not know they are being recorded. In many countries and US states you need everyone\'s consent to record, and their permission to share the recording.', { app: productName }),
    t('Tell participants in advance: {app} has a ready-made message for participants.', { app: productName }),
    t('You are responsible for recording lawfully. The developer has no access to your recordings: by default, everything stays on your computer.', { app: productName }),
  ]
}

export function firstRecordingNoticeText() {
  return t('Make sure participants know and agree, especially anyone in the EU or in all-party-consent US states such as California, Florida or Illinois. Don\'t record conversations you\'re not part of.')
}

export function recordingAcknowledgementText() {
  return t('I understand I\'m responsible for telling participants and recording lawfully.')
}

/** Copy the ready-made message for the call chat (d), localized; same text as the banner's button */
export function noticeMessage(): string {
  return t('Hi! I\'m recording this meeting for my notes. The recording and transcript stay on my computer and won\'t be published. If you\'d rather not be recorded, let me know and I\'ll stop.')
}

/**
 * Before the first recording: the consent checkbox (b). [Record] stays disabled until it is ticked; [Copy notice]
 * copies the message for the chat (d); [Cancel] starts nothing. Esc or a click away is Cancel.
 */
export function RecordingNoticeDialog({ busy = false, onAccept, onCancel }: { busy?: boolean; onAccept(): void; onCancel(): void }) {
  const [checked, setChecked] = useState(false)
  const [copied, setCopied] = useState(false)
  const [doc, setDoc] = useState(false)
  const copy = () => { void navigator.clipboard.writeText(noticeMessage()).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000) }) }
  if (doc) return <Modal testId="recording-rules-details" title={t('Recording rules')} description={recordingRulesText()} onCancel={() => setDoc(false)}>
    <div className="modal-actions"><ModalClose className="workspace-button">{t('Close')}</ModalClose></div>
  </Modal>
  return (
    <Modal testId="recording-notice" role="alertdialog" title={t('Before your first recording')}
      description={firstRecordingNoticeText()}
      onCancel={onCancel} busy={busy}>
      <label className="confirm-checkbox">
        <Checkbox data-testid="recording-notice-checkbox" checked={checked} onChange={e => setChecked(e.target.checked)} />
        <span>{recordingAcknowledgementText()}</span>
      </label>
      <div className="modal-actions">
        <button data-testid="recording-notice-copy" className="workspace-button" onClick={copy}>{copied ? t('Copied') : t('Copy notice')}</button>
        <button data-testid="recording-notice-record" className="modal-button primary" disabled={busy || !checked} onClick={onAccept}>{t('Record')}</button>
        <ModalClose data-testid="recording-notice-cancel" data-dialog-cancel disabled={busy} className="workspace-button">{t('Cancel')}</ModalClose>
      </div>
      <p className="legal-links">
        <button type="button" className="text-action" data-testid="recording-notice-rules" onClick={() => setDoc(true)}>{t('Recording rules')}</button>
      </p>
    </Modal>
  )
}
