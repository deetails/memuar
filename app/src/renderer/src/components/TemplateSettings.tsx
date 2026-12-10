import { useEffect, useState } from 'react'
import { t } from '../../../shared/i18n'
import type { SummaryTemplate, TemplateFields } from '../../../shared/summaryTemplates'
import { ConfirmDialog } from './ConfirmDialog'

const blank: TemplateFields = { title: '', prompt: '', rules: [], participants: [], upperBound: false, multiSession: false, recap: false }
const button = 'workspace-button'
const field = 'w-full rounded-md border border-line bg-float px-2 py-1'

export function TemplateSettings() {
  const [templates, setTemplates] = useState<SummaryTemplate[]>([])
  const [editor, setEditor] = useState<{ id?: string; fields: TemplateFields }>()
  const [resetId, setResetId] = useState<string>()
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
  const edit = (template?: SummaryTemplate, copy = false) => {
    setFailed(false)
    setEditor({ id: copy ? undefined : template?.id, fields: template ?? blank })
    setRules(template?.rules.map(({ kind, pattern }) => kind === 'glob' ? `=${pattern}` : pattern.replace(/^[=\\]/, '\\$&')).join('\n') ?? '')
    setParticipants(template?.participants.join('\n') ?? '')
  }
  const change = (patch: Partial<TemplateFields>) => setEditor(current => current && { ...current, fields: { ...current.fields, ...patch } })
  const lines = (value: string) => value.split('\n').map(line => line.trim()).filter(Boolean)

  const selected = templates.find(template => template.id === editor?.id)
  const form = editor && <form className="grid gap-2 rounded-lg border border-line p-3" onSubmit={event => {
      event.preventDefault()
      if (busy) return
      void perform(async () => {
        await api.save({
          ...editor.fields,
          description: editor.fields.description?.trim(),
          participants: lines(participants),
          rules: lines(rules).map(line => line.startsWith('\\') && /^[=\\]/.test(line[1])
            ? { kind: 'contains', pattern: line.slice(1) }
            : line.startsWith('=')
              ? { kind: 'glob', pattern: line.slice(1) }
              : { kind: 'contains', pattern: line }),
        }, editor.id)
        setEditor(undefined)
      })
    }}>
      {selected?.builtin && <p className="text-muted">{t('Saving keeps all template fields as your local version across app updates. Reset restores the current built-in version.')}</p>}
      <label>{t('Template name')}<input className={field} required maxLength={120} value={editor.fields.title} onChange={e => change({ title: e.target.value })} /></label>
      <label>{t('Template description')}<textarea className={field} rows={2} maxLength={500} value={editor.fields.description ?? ''} onChange={e => change({ description: e.target.value })} /></label>
      <label>{t('Template instructions')}<textarea className={field} rows={7} required maxLength={12000} value={editor.fields.prompt} onChange={e => change({ prompt: e.target.value })} /></label>
      <label>{t('Title rules, one per line. Prefix a wildcard pattern with =. Use * or ?.')}<textarea className={field} rows={3} value={rules} onChange={e => setRules(e.target.value)} />
        <span className="text-muted">{t('For literal text starting with = or \\, prefix it with \\.')}</span>
      </label>
      <label>{t('Participants or groups, one per line')}<textarea className={field} rows={3} value={participants} onChange={e => setParticipants(e.target.value)} /></label>
      <label>{t('Participant count')}<input className={field} type="number" min={1} max={100} value={editor.fields.peopleCount ?? ''} onChange={e => change({ peopleCount: e.target.value ? e.target.valueAsNumber : undefined })} /></label>
      <label><input type="checkbox" checked={editor.fields.upperBound} onChange={e => change({ upperBound: e.target.checked })} /> {t('Count is an upper bound')}</label>
      <label><input type="checkbox" checked={editor.fields.multiSession} onChange={e => change({ multiSession: e.target.checked })} /> {t('Separate conversations')}</label>
      <label><input type="checkbox" checked={editor.fields.recap} onChange={e => change({ recap: e.target.checked })} /> {t('Include a recording recap')}</label>
      <div className="flex flex-wrap gap-2">
        <button className={`${button} primary`} type="submit" disabled={busy}>{t('Save')}</button>
        <button className={button} type="button" disabled={busy} onClick={() => setEditor(undefined)}>{t('Cancel')}</button>
        {selected?.builtin && <button className={button} type="button" disabled={busy || !selected.customized} onClick={() => setResetId(selected.id)}>{t('Reset template')}</button>}
      </div>
    </form>

  return <section className="mt-5 grid gap-3" aria-label={t('Summary templates')}>
    <h3 className="font-medium">{t('Summary templates')}</h3>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={button} disabled={busy} onClick={() => edit()}>{t('New template')}</button>
      <button type="button" className={button} disabled={busy} onClick={() => void perform(() => api.import())}>{t('Import template')}</button>
    </div>
    {failed && <p role="alert">{t('Could not complete the template operation.')}</p>}
    {editor && !editor.id && form}
    <ol className="grid gap-2">
      {templates.map((template, index) => <li className="grid gap-1 rounded-lg border border-line" key={template.id}>
        <button type="button" className="grid gap-1 rounded-t-lg px-2 pt-2 text-start hover:bg-float focus-visible:outline focus-visible:outline-2"
          disabled={busy} aria-label={`${editor?.id === template.id ? t('Close') : t('Open')} ${template.title}`} aria-expanded={editor?.id === template.id}
          onClick={() => editor?.id === template.id ? setEditor(undefined) : edit(template)}>
          <span className="font-medium">{template.title}</span>
          {template.description && <span className="text-muted">{template.description}</span>}
          <span className="text-xs text-muted">{editor?.id === template.id ? t('Close') : t('Open')}</span>
        </button>
        <div className="flex flex-wrap gap-1 px-2 pb-2">
          {template.builtin && <button className={button} type="button" disabled={busy} onClick={() => edit(template, true)}>{t('Copy template')}</button>}
          <button className={button} type="button" disabled={busy} onClick={() => void perform(() => api.export(template.id))}>{t('Export')}</button>
          {!template.builtin && <button className={button} type="button" disabled={busy} onClick={() => void perform(async () => { await api.remove(template.id); if (editor?.id === template.id) setEditor(undefined) })}>{t('Delete')}</button>}
          <button className={button} type="button" disabled={busy || index === 0} onClick={() => void perform(() => api.move(template.id, -1))}>{t('Move up')}</button>
          <button className={button} type="button" disabled={busy || index === templates.length - 1} onClick={() => void perform(() => api.move(template.id, 1))}>{t('Move down')}</button>
        </div>
        {editor?.id === template.id && form}
      </li>)}
    </ol>
    {resetId && <ConfirmDialog title={t('Reset template')}
      body={t('Remove your customization and restore the current built-in template?')}
      confirm={t('Reset template')} busy={busy} onCancel={() => setResetId(undefined)}
      onConfirm={() => void perform(async () => {
        await api.reset(resetId)
        setResetId(undefined)
        setEditor(undefined)
      })} />}
  </section>
}
