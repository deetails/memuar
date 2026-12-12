import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { t } from '../../../../shared/i18n'
import type { MaskCategory, MaskCounts } from '../../../../shared/mask/mask'
import type { MaskFindingView, MaskPrepare } from '../../../../shared/mask/api'
import { defaultWhat, findingSource, previewSpans, reviewCountsLine, type Span } from './maskUi'
import { Modal, ModalClose } from '../Modal'
import { MaskDetails } from './MaskDetails'
import { Check, Plus } from '../Icons'

/** which part of the meeting the review screen works on, and how the bridge asks for it */
type Part = { id: 'summary' | 'notes' | 'transcript'; label: string; what: 'summary' | 'notes' | 'transcript'; side?: 'mine' | 'enhanced' }

const PARTS = (): Part[] => [
  { id: 'summary', label: t('Summary'), what: 'summary', side: 'enhanced' },
  { id: 'notes', label: t('My notes'), what: 'notes', side: 'mine' },
  { id: 'transcript', label: t('Transcript'), what: 'transcript' },
]

const GROUPS: Array<{ category: MaskCategory; label: () => string }> = [
  { category: 'people', label: () => t('People found') },
  { category: 'company', label: () => t('Companies found') },
  { category: 'contact', label: () => t('Contacts found') },
  { category: 'place', label: () => t('Places found') },
  { category: 'amount', label: () => t('Amounts found') },
  { category: 'other', label: () => t('Doubtful findings') },
]

const CATEGORY_LABELS: Record<string, () => string> = {
  people: () => t('People found'), company: () => t('Companies found'), contact: () => t('Contacts found'),
  place: () => t('Places found'), amount: () => t('Amounts found'), other: () => t('Doubtful findings'),
}

/** the categories a manual mark can be filed under */
export const MARK_CATEGORIES: MaskCategory[] = ['people', 'company', 'contact', 'place', 'amount', 'other']

/**
 * The review screen: what was found on the left (grouped, with Скрыть/Оставить for each open question), the
 * before/after preview on the right, and the one action button that stays disabled until every doubtful finding
 * is answered. The model always comes from main; the window only ever sends ids and decisions.
 */
export function MaskReview({ meetingId, title, mode, hasSummary, side, onClose, onDone }: {
  meetingId: string; title: string; mode: 'copy' | 'save'; hasSummary: boolean; side: 'mine' | 'enhanced'
  onClose(): void; onDone(summary: string, counts: MaskCounts): void
}) {
  const [part, setPart] = useState<Part>(() => mode === 'copy' ? PARTS().find((p) => p.id === defaultWhat(hasSummary))! : PARTS()[0])
  const [model, setModel] = useState<MaskPrepare>()
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [word, setWord] = useState('')
  const [category, setCategory] = useState<MaskCategory>('people')
  const [limit, setLimit] = useState(120)
  const [selected, setSelected] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const preview = useRef<HTMLDivElement>(null)
  const refresh = useCallback(async () => {
    setFailed(false)
    const what = mode === 'save' ? 'markdown' : part.what
    const chosen = mode === 'save' ? side : part.side
    const r = await window.yogurt.mask.prepare(meetingId, what, chosen).catch(() => undefined)
    if (!r || !r.ok) { setFailed(true); setModel(undefined); return }
    setModel(r.prepare)
    setLimit(120)
  }, [meetingId, mode, part, side])
  useEffect(() => { void refresh() }, [refresh])
  const decide = async (findingId: string, decision: 'hide' | 'keep' | 'brand') => {
    const what = mode === 'save' ? 'markdown' : part.what
    const chosen = mode === 'save' ? side : part.side
    const r = await window.yogurt.mask.decide(meetingId, findingId, decision, what, chosen).catch(() => undefined)
    if (r?.ok) setModel(r.prepare)
    else setFailed(true)
  }
  const mark = async (text: string, cat: MaskCategory) => {
    const clean = text.replace(/\s+/g, ' ').trim().slice(0, 300)
    if (!clean) return
    const what = mode === 'save' ? 'markdown' : part.what
    const chosen = mode === 'save' ? side : part.side
    const r = await window.yogurt.mask.mark(meetingId, clean, cat, what, chosen).catch(() => undefined)
    if (r?.ok) setModel(r.prepare)
    else setFailed(true)
    setSelected('')
  }
  const act = async () => {
    setBusy(true)
    try {
      const r = mode === 'copy'
        ? await window.yogurt.mask.copy(meetingId, part.what, part.side)
        : await window.yogurt.mask.save(meetingId, side)
      if (r.ok) { onDone(r.summary, r.counts); onClose(); return }
      if (r.error === 'cancelled') return
      setFailed(true)
    } catch { setFailed(true) } finally { setBusy(false) }
  }
  /** a word picked in the preview becomes a manual mark; the button sits under the preview until then */
  const readSelection = () => {
    const selection = preview.current ? preview.current.ownerDocument.getSelection() : null
    const text = selection?.toString().replace(/\s+/g, ' ').trim() ?? ''
    setSelected(text.slice(0, 300))
  }
  const found = useMemo(() => (model?.findings ?? []).map((f) => ({ value: f.value, category: f.category, highlightOnly: f.highlightOnly })), [model])
  const pending = model?.pending ?? 0
  const line = (text: string, key: string) => <p key={key} className="mask-preview-line">{previewSpans(text, found).map(renderSpan)}</p>
  const renderSpan = (span: Span, i: number) => span.kind
    ? <mark key={i} className={`mask-hl mask-hl-${span.kind}`}>{span.text}</mark>
    : <span key={i}>{span.text}</span>
  return (
    <Modal testId="mask-review" title={t('Review before sharing — “{title}”', { title })} onCancel={onClose} busy={busy}>
      <p data-testid="mask-review-counts" className="mask-review-counts">{model ? reviewCountsLine(model.counts) : ''}</p>
      {mode === 'copy' && <div role="tablist" aria-label={t('Share')} className="mask-part-picker" data-testid="mask-review-part">
        {PARTS().map((p) => <button key={p.id} type="button" role="tab" aria-selected={part.id === p.id} disabled={p.id === 'summary' && !hasSummary}
          data-testid={`mask-review-part-${p.id}`} onClick={() => setPart(p)} className={part.id === p.id ? 'mask-choice-on' : ''}>{p.label}</button>)}
      </div>}
      <div className="mask-review-body">
        <div ref={list} data-testid="mask-review-list" className="mask-review-list" onScroll={(e) => {
          const el = e.currentTarget
          if (el.scrollTop + el.clientHeight >= el.scrollHeight - 200) setLimit((l) => l + 120)
        }}>
          {failed && <p role="alert" className="settings-description text-danger" data-testid="mask-review-error">
            {t('The mask could not prepare this text. Try again.')}
          </p>}
          {model && GROUPS.map(({ category, label }) => {
            const rows = model.findings.filter((f) => f.category === category)
            if (!rows.length) return null
            return <section key={category} data-testid={`mask-review-group-${category}`} className="mask-review-group">
              <h3>{label()}{category === 'other' && <span className="mask-review-group-note">{t('By default “Ask”: highlighted, you decide')}</span>}</h3>
              {rows.slice(0, limit).map((f) => <MaskFindingRow key={f.id} finding={f} onDecide={decide} onBrand={() => void decide(f.id, 'brand')} />)}
              {rows.length > limit && <p className="settings-description">{t('{count} more…', { count: rows.length - limit })}</p>}
            </section>
          })}
          {model && <p data-testid="mask-review-languages" className="mask-review-languages">
            {t('Languages: the name dictionaries in the first version are Russian and English. For other languages the pattern rules work (emails, phone numbers, links, @-mentions), the “possible name” highlight for capitalized words not at a sentence start, and manual marks. For other languages the mask finds less — check the text especially carefully.')}
          </p>}
          {model && <div className="mask-review-add">
            <h3>{t('Add a mark by hand')}</h3>
            <div className="mask-review-add-form">
              <input data-testid="mask-review-word" value={word} maxLength={300} placeholder={t('Word or phrase to hide')} aria-label={t('Word or phrase to hide')}
                onChange={(e) => setWord(e.target.value)} className="settings-name-field mask-words-input" />
              <select data-testid="mask-review-category" aria-label={t('Category')} value={category} onChange={(e) => setCategory(e.target.value as MaskCategory)} className="settings-select">
                {MARK_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]()}</option>)}
              </select>
              <button type="button" data-testid="mask-review-add" disabled={!word.trim()} onClick={() => { void mark(word, category); setWord('') }}
                className="workspace-button settings-action"><Plus size={13} aria-hidden="true" />{t('Add')}</button>
            </div>
            <p className="settings-description">{t('You can also select a word in the text on the right and choose “Hide”.')}</p>
          </div>}
        </div>
        <div className="mask-review-preview">
          <div ref={preview} data-testid="mask-review-preview" className="mask-review-preview-scroll" onMouseUp={readSelection}>
            <h4>{t('Before the mask')}</h4>
            <div className="mask-preview-pane">{model ? model.preview.map((p, i) => line(p.source, 's' + i)) : null}</div>
            <h4>{t('After the mask — what goes out')}</h4>
            <div className="mask-preview-pane mask-preview-after" data-testid="mask-review-after">{model ? model.preview.map((p, i) => <p key={i} className="mask-preview-line">{p.masked}</p>) : null}</div>
          </div>
          <p className="mask-preview-legend">{t('people · companies · contacts · amounts · possible name — highlight only')}</p>
          {selected && <div className="mask-review-selection" data-testid="mask-review-selection">
            <span className="mask-review-selection-word">{selected}</span>
            <button type="button" data-testid="mask-review-hide-selection" onClick={() => void mark(selected, 'other')}>{t('Hide')}</button>
          </div>}
        </div>
      </div>
      <div className="mask-review-footer">
        {pending > 0 && <p data-testid="mask-review-pending" role="alert" className="settings-description text-danger">
          {t('{count} doubtful findings left to decide. Until you do, sharing is unavailable.', { count: pending })}
        </p>}
        <p className="settings-description">{t('Check the text before sending: the search is automatic and may miss a name or a recognizable detail. The mask helps lower the risk.')}</p>
        <MaskDetails />
        <div className="modal-actions mask-review-actions">
          <ModalClose data-testid="mask-review-cancel" data-dialog-cancel className="workspace-button">{t('Cancel')}</ModalClose>
          <button data-testid="mask-review-action" disabled={busy || pending > 0 || !model || failed} onClick={() => void act()} className="modal-button primary">
            {mode === 'copy' ? t('Copy with mask') : t('Save with mask…')}
          </button>
        </div>
      </div>
    </Modal>
  )
}

/** one finding row: the code it would get, the word as written, where it came from, how often, and the answer */
function MaskFindingRow({ finding, onDecide, onBrand }: { finding: MaskFindingView; onDecide(id: string, decision: 'hide' | 'keep'): void; onBrand(): void }) {
  const decided = finding.decision
  return (
    <div data-testid="mask-review-finding" data-finding={finding.id} data-decision={decided ?? ''} className="mask-finding">
      <code className="mask-code-sample">{decided === 'keep' || (finding.doubtful && !decided) ? '—' : finding.code}</code>
      <span className="mask-finding-word">{finding.value}</span>
      <span className="mask-finding-source">{findingSource(finding.source)}</span>
      <span className="mask-finding-count">{t('{count} times', { count: finding.count })}</span>
      {finding.doubtful
        ? <span className="mask-finding-choice" role="group" aria-label={finding.value}>
          <button type="button" data-testid="mask-finding-hide" aria-pressed={decided === 'hide'} onClick={() => onDecide(finding.id, 'hide')} className={decided === 'hide' ? 'mask-choice-on' : ''}>{t('Hide')}</button>
          <button type="button" data-testid="mask-finding-keep" aria-pressed={decided === 'keep'} onClick={() => onDecide(finding.id, 'keep')} className={decided === 'keep' ? 'mask-choice-on' : ''}>{t('Keep')}</button>
          {/^[A-Za-z][A-Za-z\s&.-]*$/.test(finding.value) && <button type="button" data-testid="mask-finding-brand" onClick={onBrand}>{t('It’s a brand')}</button>}
        </span>
        : decided === 'hide' && <span className="mask-finding-choice"><Check size={13} aria-hidden="true" className="text-muted" /></span>}
    </div>
  )
}
