import { useState } from 'react'
import { t } from '../../../shared/i18n'
import { Checkbox } from './Checkbox'
import { Modal, ModalClose } from './Modal'

/**
 * A plain confirmation: a title, a body, [Cancel] and one primary action; Esc or a click away is Cancel, so
 * declining is always safe (unlike the found-models question). checkboxLabel: the primary button waits for a tick.
 */
export function ConfirmDialog({ title, body, confirm, cancel = t('Cancel'), checkboxLabel, busy = false, onConfirm, onCancel }: {
  title: string; body: string; confirm: string; cancel?: string
  checkboxLabel?: string; busy?: boolean; onConfirm(checked: boolean): void; onCancel(): void }) {
  const [checked, setChecked] = useState(false)
  return (
    <Modal testId="confirm-dialog" title={title} description={body} onCancel={onCancel} busy={busy}>
      {checkboxLabel && <label className="confirm-checkbox">
        <Checkbox data-testid="confirm-checkbox" checked={checked} onChange={e => setChecked(e.target.checked)} />
        <span>{checkboxLabel}</span>
      </label>}
      <div className="modal-actions">
        <ModalClose data-testid="confirm-cancel" data-dialog-cancel disabled={busy} className="workspace-button">{cancel}</ModalClose>
        <button data-testid="confirm-ok" disabled={busy || (!!checkboxLabel && !checked)} className="modal-button primary"
          onClick={() => onConfirm(checked)}>{confirm}</button>
      </div>
    </Modal>
  )
}
