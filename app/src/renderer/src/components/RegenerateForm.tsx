import { useEffect, useLayoutEffect, useState } from 'react'
import { X } from './Icons'
import { REWRITE_NOTE_MAX } from '../../../shared/rewriteNote'
import { t } from '../../../shared/i18n'
import type { NoteView } from '../../../shared/types'
import type { SummaryTemplate, SummaryTemplateRequest } from '../../../shared/summaryTemplates'
import { templateChoiceHint } from '../summaryPresentation'

export function RegenerateForm({ active, edited, disabled, hasSummary, onClose, onSubmit, view }: {
  hasSummary: boolean; active: boolean; edited: boolean; disabled: boolean; onClose: () => void; onSubmit: (note: string, request?: SummaryTemplateRequest) => void; view?: NoteView
}) {
  const [note, setNote] = useState('')
  const [templates, setTemplates] = useState<SummaryTemplate[]>([])
  const [selection, setSelection] = useState(view?.templateSelection ?? '')
  const [boundaries, setBoundaries] = useState<NonNullable<SummaryTemplateRequest['boundaries']>>([])
  const [boundaryMode, setBoundaryMode] = useState(false)
  useLayoutEffect(() => {
    if (!active) return
    setNote('')
    setSelection(view?.templateSelection ?? '')
    setBoundaries(view?.appliedTemplate?.boundaries ?? [])
    setBoundaryMode(false)
  }, [active, view?.templateSelection, view?.appliedTemplate?.boundaries])
  useEffect(() => {
    if (!active || !window.yogurt.templates) return
    let current = true
    void window.yogurt.templates.list().then(list => { if (current) setTemplates(list) }, () => { if (current) setTemplates([]) })
    return () => { current = false }
  }, [active])
  const action = hasSummary ? t('Regenerate summary') : t('Generate summary')
  const sorted = [...boundaries].sort((a, b) => a.ms - b.ms)
  const valid = sorted.every((item, index) => Number.isSafeInteger(item.ms) && item.ms > (sorted[index - 1]?.ms ?? 0))
  const edit = (index: number, patch: Partial<(typeof boundaries)[number]>) => setBoundaries(items => items.map((item, i) => i === index ? { ...item, ...patch } : item))
  return <form onSubmit={(e) => {
    e.preventDefault()
    if (disabled || (boundaryMode && !valid)) return
    onSubmit(note.trim(), boundaryMode ? { boundaries: sorted } : { selection: selection || null })
  }}>
    <div className="summary-regenerate-heading"><span>{action}</span>
      <button type="button" className="ghost-btn workspace-icon" aria-label={t('Close')} onClick={onClose}><X size={14} aria-hidden="true" /></button>
    </div>
    <input autoFocus data-testid="note-regenerate-input" className="summary-regenerate-input" aria-label={t('Note for the summary')}
      placeholder={t('Add a note, like shorter or in Spanish')} maxLength={REWRITE_NOTE_MAX} value={note}
      onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && e.nativeEvent.isComposing) e.preventDefault() }} />
    <div className="my-2 grid gap-1 text-sm">
      {view?.appliedTemplate && <p>{t('Applied template')}: {view.appliedTemplate.title}{templateChoiceHint(view.appliedTemplate) ? ` · ${templateChoiceHint(view.appliedTemplate)}` : ''}</p>}
      <label>{t('Summary template')} <select disabled={boundaryMode} value={selection} onChange={e => setSelection(e.target.value)}>
        <option value="">{t('Automatic')}</option>
        {selection && !templates.some(template => template.id === selection) && <option value={selection}>{view?.appliedTemplate?.title ?? selection}</option>}
        {templates.map(template => <option key={template.id} value={template.id}>{template.title}</option>)}
      </select></label>
      {view?.appliedTemplate?.boundaries && selection === (view.templateSelection ?? '') && <>
        <label><input type="checkbox" checked={boundaryMode} onChange={e => setBoundaryMode(e.target.checked)} /> {t('Edit conversation boundaries')}</label>
        {boundaryMode && <div className="grid max-h-56 gap-2 overflow-y-auto">
          {boundaries.map((boundary, index) => <div className="flex flex-wrap items-center gap-2" key={index}>
            <label>{t('Start (seconds)')} <input className="w-20" type="number" min="0.001" step="0.001" required value={Number.isFinite(boundary.ms) ? boundary.ms / 1000 : ''} onChange={e => edit(index, { ms: Math.round(e.target.valueAsNumber * 1000) })} /></label>
            <label><input type="checkbox" checked={boundary.uncertain} onChange={e => edit(index, { uncertain: e.target.checked })} /> {t('Uncertain')}</label>
            <button type="button" className="workspace-button" onClick={() => setBoundaries(items => items.filter((_, i) => i !== index))}>{t('Remove')}</button>
          </div>)}
          <button type="button" className="workspace-button" onClick={() => setBoundaries(items => [...items, { ms: NaN, uncertain: false }])}>{t('Add boundary')}</button>
        </div>}
      </>}
    </div>
    {edited && <p id="note-rewrite-description" data-testid="note-confirm" className="summary-regenerate-warning">{t('Your edits to the summary will be replaced.')}</p>}
    <div className="summary-regenerate-actions"><button data-testid="note-write-again-confirm" type="submit" disabled={disabled || (boundaryMode && !valid)} className="workspace-button primary">{boundaryMode ? t('Regenerate affected conversations') : hasSummary ? t('Regenerate') : t('Generate summary')}</button></div>
  </form>
}
