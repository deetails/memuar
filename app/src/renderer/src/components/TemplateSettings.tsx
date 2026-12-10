import { useEffect, useState } from 'react'
import { t } from '../../../shared/i18n'
import type { SummaryTemplate, TemplateFields } from '../../../shared/summaryTemplates'

const blank: TemplateFields = { title: '', prompt: '', rules: [], participants: [], upperBound: false, multiSession: false, recap: false }
const button = 'workspace-button'
const field = 'w-full rounded-md border border-line bg-float px-2 py-1'

export function TemplateSettings() {
  const [templates, setTemplates] = useState<SummaryTemplate[]>([])
  const [editor, setEditor] = useState<{ id?: string; fields: TemplateFields }>()
  const [rules, setRules] = useState('')
  const [participants, setParticipants] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const api = window.yogurt.templates
  useEffect(() => { if (api) void api.list().then(setTemplates, () => setFailed(true)) }, [api])

  const perform = async (action: () => Promise<unknown>) => {
    setFailed(false)
    setBusy(true)
    try { await action(); setTemplates(await api.list()) }
    catch { setFailed(true) }
    finally { setBusy(false) }
  }
  const edit = (template?: SummaryTemplate) => {
    setEditor({ id: template?.builtin ? undefined : template?.id, fields: template ?? blank })
    setRules(template?.rules.map(rule => `${rule.kind === 'glob' ? '=' : ''}${rule.pattern}`).join('\n') ?? '')
    setParticipants(template?.participants.join('\n') ?? '')
  }
  const change = (patch: Partial<TemplateFields>) => setEditor(current => current && { ...current, fields: { ...current.fields, ...patch } })
  const lines = (value: string) => value.split('\n').map(line => line.trim()).filter(Boolean)

  return <section className="mt-5 grid gap-3" aria-label={t('Summary templates')}>
    <h3 className="font-medium">{t('Summary templates')}</h3>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={button} disabled={busy} onClick={() => edit()}>{t('New template')}</button>
      <button type="button" className={button} disabled={busy} onClick={() => void perform(() => api.import())}>{t('Import template')}</button>
    </div>
    {failed && <p role="alert">{t('Could not complete the template operation.')}</p>}
    {editor && <form className="grid gap-2 rounded-lg border border-line p-3" onSubmit={event => {
      event.preventDefault()
      void perform(async () => {
        await api.save({ ...editor.fields, participants: lines(participants), rules: lines(rules).map(line => line.startsWith('=') ? { kind: 'glob', pattern: line.slice(1) } : { kind: 'contains', pattern: line }) }, editor.id)
        setEditor(undefined)
      })
    }}>
      <label>{t('Template name')}<input className={field} required maxLength={120} value={editor.fields.title} onChange={e => change({ title: e.target.value })} /></label>
      <label>{t('Template instructions')}<textarea className={field} rows={7} required maxLength={12000} value={editor.fields.prompt} onChange={e => change({ prompt: e.target.value })} /></label>
      <label>{t('Title rules, one per line. Prefix a wildcard pattern with =. Use * or ?.')}<textarea className={field} rows={3} value={rules} onChange={e => setRules(e.target.value)} /></label>
      <label>{t('Participants or groups, one per line')}<textarea className={field} rows={3} value={participants} onChange={e => setParticipants(e.target.value)} /></label>
      <label>{t('Participant count')}<input className={field} type="number" min={1} max={100} value={editor.fields.peopleCount ?? ''} onChange={e => change({ peopleCount: e.target.value ? e.target.valueAsNumber : undefined })} /></label>
      <label><input type="checkbox" checked={editor.fields.upperBound} onChange={e => change({ upperBound: e.target.checked })} /> {t('Count is an upper bound')}</label>
      <label><input type="checkbox" checked={editor.fields.multiSession} onChange={e => change({ multiSession: e.target.checked })} /> {t('Separate conversations')}</label>
      {editor.fields.multiSession && <label><input type="checkbox" checked={editor.fields.recap} onChange={e => change({ recap: e.target.checked })} /> {t('Include a recording recap')}</label>}
      <div className="flex gap-2">
        <button className={`${button} primary`} type="submit" disabled={busy}>{t('Save')}</button>
        <button className={button} type="button" disabled={busy} onClick={() => setEditor(undefined)}>{t('Cancel')}</button>
      </div>
    </form>}
    <ol className="grid gap-2">
      {templates.map((template, index) => <li className="grid gap-1 rounded-lg border border-line p-2" key={template.id}>
        <div className="font-medium">{template.title}</div>
        {template.description && <p className="text-muted">{template.description}</p>}
        <div className="flex flex-wrap gap-1">
          <button className={button} type="button" disabled={busy} onClick={() => edit(template)}>{template.builtin ? t('Copy template') : t('Edit')}</button>
          <button className={button} type="button" disabled={busy} onClick={() => void perform(() => api.export(template.id))}>{t('Export')}</button>
          {!template.builtin && <button className={button} type="button" disabled={busy} onClick={() => void perform(async () => { await api.remove(template.id); if (editor?.id === template.id) setEditor(undefined) })}>{t('Delete')}</button>}
          <button className={button} type="button" disabled={busy || index === 0} onClick={() => void perform(() => api.move(template.id, -1))}>{t('Move up')}</button>
          <button className={button} type="button" disabled={busy || index === templates.length - 1} onClick={() => void perform(() => api.move(template.id, 1))}>{t('Move down')}</button>
        </div>
      </li>)}
    </ol>
  </section>
}
