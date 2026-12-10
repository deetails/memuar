import { useState } from 'react'
import { t } from '../../../shared/i18n'
import { LegalDocument, type LegalKind } from './LegalDocument'
import { Modal, ModalClose } from './Modal'
import { firstRecordingNoticeText, recordingAcknowledgementText, recordingRulesText } from './RecordingNoticeDialog'

export function LegalInformation({ onClose }: { onClose(): void }) {
  const [view, setView] = useState<'rules' | 'notice' | LegalKind | null>(null)
  const back = () => setView(null)

  if (view === 'privacy' || view === 'terms') return <LegalDocument kind={view} onClose={back} onDismiss={back} />
  if (view === 'rules' || view === 'notice') return (
    <Modal key={view} testId={`legal-info-${view}`} onCancel={back} onDismiss={back}
      title={view === 'rules' ? t('Record responsibly') : t('Before your first recording')}
      description={view === 'rules' ? recordingRulesText() : firstRecordingNoticeText()}>
      {view === 'notice' && <div className="about-molva"><p className="settings-description">{recordingAcknowledgementText()}</p></div>}
      <div className="modal-actions"><ModalClose data-dialog-cancel className="workspace-button">{t('Close')}</ModalClose></div>
    </Modal>
  )

  return (
    <Modal key="index" testId="legal-info" title={t('Legal information')} onCancel={onClose} onDismiss={onClose}>
      <div className="about-molva">
        <div className="about-molva-links">
          <button type="button" className="workspace-button" data-dialog-focus data-testid="legal-info-open-rules" onClick={() => setView('rules')}>{t('Record responsibly')}</button>
          <button type="button" className="workspace-button" data-testid="legal-info-open-notice" onClick={() => setView('notice')}>{t('Before your first recording')}</button>
          <button type="button" className="workspace-button" data-testid="legal-info-open-privacy" onClick={() => setView('privacy')}>{t('Privacy Policy')}</button>
          <button type="button" className="workspace-button" data-testid="legal-info-open-terms" onClick={() => setView('terms')}>{t('Terms')}</button>
        </div>
      </div>
      <div className="modal-actions"><ModalClose className="workspace-button">{t('Close')}</ModalClose></div>
    </Modal>
  )
}
