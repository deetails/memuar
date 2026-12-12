import { useState } from 'react'
import { t } from '../../../../shared/i18n'
import { productName } from '../../../../shared/project'
import { Modal, ModalClose } from '../Modal'

/** the four lawyer-checked caveats of the first-run dialog, in the order they are always shown */
const CAVEATS = () => [
  t('The mask does not replace the participants’ consent to recording the meeting and to sharing its text with third parties, including AI services. That is your responsibility.'),
  t('The search is automatic and may miss a name, a job title, a city or a recognizable detail. Check the text before sending.'),
  t('Only this computer knows what a code stands for. Losing or leaking the code table reveals the names.'),
  t('{app} sends nothing itself. What to send, and where, is your decision.', { app: productName }),
]

/**
 * The dialog the mask always shows before it is first turned on, whichever way that happened (the settings switch
 * or a masked menu item): four caveats and «Понятно». Escape, a click away and closing all answer “not yet”, so
 * the switch stays off; after «Понятно» the dialog never comes back for that version.
 */
export function MaskIntro({ version, onAccept, onCancel }: { version: number; onAccept(): Promise<void> | void; onCancel(): void }) {
  const [busy, setBusy] = useState(false)
  return (
    <Modal testId="mask-intro" title={t('You are turning on the name mask')}
      description={t('The mask replaces names, companies and contacts with codes before you yourself send the text to an AI service.')}
      onCancel={onCancel} onDismiss={onCancel} busy={busy}>
      <ol className="mask-intro-caveats">
        {CAVEATS().map((text, i) => <li key={i}>{text}</li>)}
      </ol>
      <div className="modal-actions">
        <ModalClose data-testid="mask-intro-cancel" data-dialog-cancel className="workspace-button">{t('Cancel')}</ModalClose>
        <button data-testid="mask-intro-accept" disabled={busy} className="modal-button primary"
          onClick={() => { setBusy(true); void Promise.resolve(onAccept()).finally(() => setBusy(false)) }}>{t('Got it')}</button>
      </div>
      {/* the version the dialog answers, so a future bump shows it again */}
      <span hidden aria-hidden="true">{version}</span>
    </Modal>
  )
}
