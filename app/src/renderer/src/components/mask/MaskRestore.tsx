import { useEffect, useRef, useState } from 'react'
import { t } from '../../../../shared/i18n'
import { CODE_RE } from '../../../../shared/mask/codes'
import { restoreStatusLines, restoreSubtitle } from './maskUi'
import { Modal, ModalClose } from '../Modal'
import { Copy } from '../Icons'

/**
 * «Вернуть имена»: the AI service's answer on the left, the same text with the real names back on the right.
 * Opened from the Share menu it starts filled from the clipboard; every restore stays on this computer and the
 * result reaches the clipboard only through the person's own click on «Скопировать с именами».
 */
export function MaskRestore({ fromClipboard, onClose }: { fromClipboard: boolean; onClose(): void }) {
  const [text, setText] = useState('')
  const [result, setResult] = useState<{ text: string; restored: number; unknownCodes: string[]; unavailable: number }>()
  const [copied, setCopied] = useState(false)
  const [failed, setFailed] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (!fromClipboard) return
    void navigator.clipboard.readText().then((pasted) => { if (pasted) setText(pasted.slice(0, 500_000)) }, () => undefined)
  }, [fromClipboard])
  useEffect(() => { field.current?.focus() }, [])
  useEffect(() => {
    if (!text.trim()) { setResult(undefined); return undefined }
    let live = true
    const timer = setTimeout(() => {
      void window.yogurt.mask.unmaskText(text).then((r) => {
        if (!live) return
        if (r.ok) setResult({ text: r.text, restored: r.restored, unknownCodes: r.unknownCodes, unavailable: r.unavailable })
        else setFailed(true)
      }, () => { if (live) setFailed(true) })
    }, 200)
    return () => { live = false; clearTimeout(timer) }
  }, [text])
  const copy = () => {
    if (!result) return
    void navigator.clipboard.writeText(result.text).then(() => setCopied(true), () => setFailed(true))
    setTimeout(() => setCopied(false), 2000)
  }
  /** the restored text with every code highlighted, so what came back is visible at a glance */
  const withCodes = (value: string) => {
    const out = []
    let at = 0
    for (const m of value.matchAll(CODE_RE)) {
      const start = m.index ?? 0
      if (start > at) out.push(<span key={out.length}>{value.slice(at, start)}</span>)
      out.push(<mark key={out.length} className="mask-code-hl">{m[0]}</mark>)
      at = start + m[0].length
    }
    if (at < value.length) out.push(<span key={out.length}>{value.slice(at)}</span>)
    return out
  }
  return (
    <Modal testId="mask-restore" title={t('Restore names')} description={restoreSubtitle()} onCancel={onClose}>
      <div className="mask-restore">
        <label htmlFor="mask-restore-input" className="settings-label">{t('AI answer')}</label>
        <textarea ref={field} id="mask-restore-input" data-testid="mask-restore-input" value={text} spellCheck={false}
          onChange={(e) => { setText(e.target.value); setFailed(false) }} className="mask-restore-input" rows={6} />
        <p className="settings-label mask-restore-result-label">{t('With real names')}</p>
        <div data-testid="mask-restore-result" className="mask-restore-result" aria-live="polite">
          {result ? withCodes(result.text) : <span className="text-muted">{'—'}</span>}
        </div>
        {failed && <p role="alert" className="settings-description text-danger">{t('The mask cannot be turned on: the system key storage is unavailable on this computer.')}</p>}
        {result && <div data-testid="mask-restore-status" className="mask-restore-status">
          {restoreStatusLines(result).map((line, i) => <p key={i}>{line}</p>)}
        </div>}
      </div>
      <div className="modal-actions">
        <ModalClose data-testid="mask-restore-close" data-dialog-cancel className="workspace-button">{t('Close')}</ModalClose>
        <button data-testid="mask-restore-copy" disabled={!result} onClick={copy} className="modal-button primary">
          <Copy size={13} aria-hidden="true" className={copied ? '' : 'text-muted'} />{copied ? t('Copied') : t('Copy with names')}
        </button>
      </div>
    </Modal>
  )
}
