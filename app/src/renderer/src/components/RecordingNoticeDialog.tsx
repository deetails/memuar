import { useState } from 'react'
import { t } from '../../../shared/i18n'
import { productName } from '../../../shared/project'
import { Checkbox } from './Checkbox'
import { Modal, ModalClose } from './Modal'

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
  const copy = () => { void navigator.clipboard.writeText(noticeMessage()).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000) }) }
  return (
    <Modal testId="recording-notice" role="alertdialog" title={t('Before your first recording')}
      description={t('Make sure participants know and agree, especially anyone in the EU or in all-party-consent US states such as California, Florida or Illinois. Don\'t record conversations you\'re not part of.')}
      onCancel={onCancel} busy={busy}>
      <label className="confirm-checkbox">
        <Checkbox data-testid="recording-notice-checkbox" checked={checked} onChange={e => setChecked(e.target.checked)} />
        <span>{t('I understand I\'m responsible for telling participants and recording lawfully.')}</span>
      </label>
      <div className="modal-actions">
        <button data-testid="recording-notice-copy" className="workspace-button" onClick={copy}>{copied ? t('Copied') : t('Copy notice')}</button>
        <button data-testid="recording-notice-record" className="modal-button primary" disabled={busy || !checked} onClick={onAccept}>{t('Record')}</button>
        <ModalClose data-testid="recording-notice-cancel" data-dialog-cancel disabled={busy} className="workspace-button">{t('Cancel')}</ModalClose>
      </div>
    </Modal>
  )
}
