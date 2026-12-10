import { useState } from 'react'
import { language, t } from '../../../shared/i18n'
import type { FoundModels, ReuseChoice } from '../../../shared/models'
import { Modal, ModalClose } from './Modal'

/** The size of a model, the way the person reads it */
export function foundSize(bytes: number) {
  const unit = bytes >= 1e9 ? 'gigabyte' : bytes >= 1e6 ? 'megabyte' : bytes >= 1e3 ? 'kilobyte' : 'byte'
  const divisor = bytes >= 1e9 ? 1e9 : bytes >= 1e6 ? 1e6 : bytes >= 1e3 ? 1e3 : 1
  return new Intl.NumberFormat(language(), { style: 'unit', unit, unitDisplay: 'short', maximumFractionDigits: 1 }).format(bytes / divisor)
}

/**
 * The question when Molva finds models already on this computer: use those copies, or download them again. The
 * copies are in another app's models folder, in the Hugging Face cache, or in a folder the person chose. Only the
 * two buttons answer the question: clicking away, Escape, blur, moving the window to another monitor, a renderer
 * reload or anything else does nothing, so the question stays pending until an answer really comes.
 */
export function FoundModelsDialog({ found, onAnswer, onDismiss }: { found: FoundModels; onAnswer(choice: ReuseChoice): void; onDismiss?(): void }) {
  const [busy, setBusy] = useState(false)
  const answer = (choice: ReuseChoice) => { setBusy(true); onAnswer(choice) }
  return <Modal testId="models-found" title={t('Models found on this computer')}
    description={t('Memuar found these models on this computer. Use them instead of downloading them again?')}
    onCancel={() => answer('download')} onDismiss={onDismiss} busy={busy}>
    <ul className="models-found-list">
      {found.models.map(model => <li key={model.id} className="models-found-row">
        <span className="settings-label" title={model.name}>{model.name}</span>
        <span className="settings-description">{model.source}</span>
        <span className="settings-description settings-model-size">{foundSize(model.bytes)}</span>
      </li>)}
    </ul>
    <div className="modal-actions">
      <button className="modal-button primary" disabled={busy} onClick={() => answer('use')}>{t('Use')}</button>
      <ModalClose data-dialog-cancel className="workspace-button" disabled={busy}>{t('Download again')}</ModalClose>
    </div>
  </Modal>
}
