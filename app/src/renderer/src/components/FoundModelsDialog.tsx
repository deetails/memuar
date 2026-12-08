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
 * The question when Molva finds a model that is already on this computer: use that copy, or download it again. The
 * copy is in another app's folder, in the Hugging Face cache, or in a folder the person chose.
 */
export function FoundModelsDialog({ found, onAnswer }: { found: FoundModels; onAnswer(choice: ReuseChoice): void }) {
  const [busy, setBusy] = useState(false)
  const answer = (choice: ReuseChoice) => { setBusy(true); onAnswer(choice) }
  return <Modal testId="models-found" title={t('Models found on this computer')}
    description={t('Molva found these models on this computer. Use them instead of downloading them again?')}
    onCancel={() => answer('download')} busy={busy}>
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
