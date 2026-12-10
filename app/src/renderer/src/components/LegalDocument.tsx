import { useEffect, useState } from 'react'
import { language, t } from '../../../shared/i18n'
import { LEGAL_DOCS_DATE, productName } from '../../../shared/project'
import { Modal, ModalClose } from './Modal'

/** Which in-app legal document to show: privacy policy or terms of service. */
export type LegalKind = 'privacy' | 'terms'

/** File name for each legal document and language. */
const legalFile: Record<LegalKind, { ru: string; en: string }> = {
  privacy: { ru: 'privacy.ru.md', en: 'privacy.en.md' },
  terms: { ru: 'terms.ru.md', en: 'terms.en.md' },
}

export const legalDocumentFile = (kind: LegalKind, locale: string) => legalFile[kind][locale === 'ru' ? 'ru' : 'en']
export const formatLegalDocument = (text: string) => text.replaceAll('{app}', productName).replaceAll('{date}', LEGAL_DOCS_DATE)

/**
 * One of the bundled legal documents (privacy policy / terms) as plain text with headings and lists, in the
 * interface language (English for every other locale). No new dependencies: the markdown files live in
 * app/resources/legal and are read through the `legal:doc` IPC.
 */
export function LegalDocument({ kind, onClose, onDismiss }: { kind: LegalKind; onClose(): void; onDismiss?(): void }) {
  const [text, setText] = useState('')
  useEffect(() => {
    const file = legalDocumentFile(kind, language())
    let live = true
    const failed = () => { if (live) setText(t('Could not load this document.')) }
    void window.yogurt.legal.readDoc(file).then(body => {
      if (!body) failed()
      else if (live) setText(formatLegalDocument(body))
    }, failed)
    return () => { live = false }
  }, [kind])
  const title = kind === 'privacy' ? t('Privacy Policy') : t('Terms')
  return (
    <Modal testId={`legal-${kind}`} title={title} onCancel={onClose} onDismiss={onDismiss}>
      <div className="legal-document" data-testid={`legal-${kind}-body`}>
        {text.split('\n').map((line, i) => {
          const heading = line.match(/^(#{1,3})\s+(.*)$/)
          if (heading) return <h3 key={i} className="legal-heading">{heading[2]}</h3>
          if (/^\s*[-*]\s+/.test(line)) return <p key={i} className="legal-list-item">• {line.replace(/^\s*[-*]\s+/, '')}</p>
          return line.trim() ? <p key={i} className="legal-paragraph">{line.split(/(\*\*[^*]+\*\*)/).map((part, index) =>
            part.startsWith('**') ? <strong key={index}>{part.slice(2, -2)}</strong> : part)}</p> : null
        })}
      </div>
      <div className="modal-actions">
        <ModalClose data-testid="legal-close" data-dialog-cancel className="workspace-button">{t('Close')}</ModalClose>
      </div>
    </Modal>
  )
}
