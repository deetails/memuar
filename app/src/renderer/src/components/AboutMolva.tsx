import { useEffect, useState } from 'react'
import { t } from '../../../shared/i18n'
import { productName, projectRepository } from '../../../shared/project'
import { Modal, ModalClose } from './Modal'
import { LegalDocument, type LegalKind } from './LegalDocument'

/**
 * The About window: the name and version, the copyright, the attribution to Yogurt, and what the downloaded
 * models are, with links to the licences folder and the in-app legal documents. No literal product name: {app}.
 */
export function AboutMolva({ onClose }: { onClose(): void }) {
  const [version, setVersion] = useState('')
  const [doc, setDoc] = useState<LegalKind | null>(null)
  useEffect(() => { void window.yogurt.updates.status().then(s => setVersion(s.version)).catch(() => {}) }, [])
  return (
    <>
    <Modal testId="about-molva" title={t('About {app}', { app: productName })} onCancel={onClose}>
      <div className="about-molva">
        <p className="settings-label">{productName}{version ? ` ${version}` : ''}</p>
        <p className="settings-description">{t('© 2026 Yulia Kazakulova (Moje Lab). Distributed under the MIT license.')}</p>
        <p className="settings-description">{t('Based on Yogurt © 2026 Frigade, MIT. {app} is not affiliated with or endorsed by Frigade.', { app: productName })}</p>
        <p className="settings-description">{t('Models are downloaded on first run from Hugging Face and have their own terms: GigaAM v4 — © GigaChat Team (Sber), MIT · Parakeet TDT 0.6B v3 and TitaNet Large — © NVIDIA, CC BY 4.0 (converted to GGML/ONNX and quantized) · Whisper — OpenAI, MIT · Silero VAD — MIT · Gemma 4 — Google, Apache-2.0 · EmbeddingGemma — under the Gemma Terms of Use (gemma.ai/resources/terms) and Gemma Prohibited Use Policy.')}</p>
        <div className="about-molva-links">
          <button type="button" className="workspace-button" data-testid="about-licenses" onClick={() => { void window.yogurt.legal.openLicenses().catch(() => {}) }}>{t('Licenses and notices')}</button>
          <button type="button" className="workspace-button" data-testid="about-privacy" onClick={() => setDoc('privacy')}>{t('Privacy Policy')}</button>
          <button type="button" className="workspace-button" data-testid="about-terms" onClick={() => setDoc('terms')}>{t('Terms')}</button>
          <a className="workspace-button" href="https://gemma.ai/resources/terms" target="_blank" rel="noreferrer">Gemma Terms of Use</a>
          <a className="workspace-button" href="mailto:hello@mojelab.com" target="_blank" rel="noreferrer">hello@mojelab.com</a>
          <a className="workspace-button" href={projectRepository} target="_blank" rel="noopener noreferrer">{t('Source code')}</a>
        </div>
      </div>
      <div className="modal-actions">
        <ModalClose data-testid="about-close" data-dialog-cancel className="workspace-button">{t('Close')}</ModalClose>
      </div>
    </Modal>
    {doc && <LegalDocument kind={doc} onClose={() => setDoc(null)} onDismiss={() => setDoc(null)} />}
    </>
  )
}
