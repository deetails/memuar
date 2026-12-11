import { useEffect, useState } from 'react'
import { t } from '../../../shared/i18n'
import type { SummaryTemplate, TemplateChoice, TemplateFields, TemplateTitleRule } from '../../../shared/summaryTemplates'
import type { Folder } from '../../../shared/types'
import type { FolderRule, FolderRulePreview } from '../../../shared/folderRules'
import { firstMatchingRule } from '../../../shared/titleRules'
import { templateChoiceHint } from '../summaryPresentation'
import { ConfirmDialog } from './ConfirmDialog'

const blank: TemplateFields = { title: '', prompt: '', rules: [], participants: [], upperBound: false, multiSession: false, recap: false }
const button = 'workspace-button'
const field = 'w-full rounded-md border border-line bg-float px-2 py-1'

export function TemplateSettings() {
  const [templates, setTemplates] = useState<SummaryTemplate[]>([])
  const [editor, setEditor] = useState<{ id?: string; fields: TemplateFields }>()
  const [resetId, setResetId] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [rules, setRules] = useState<TemplateTitleRule[]>([])
  const [rulesDirty, setRulesDirty] = useState(false)
  const [checkTitle, setCheckTitle] = useState('')
  const [checkMinutes, setCheckMinutes] = useState('')
  const [checked, setChecked] = useState<TemplateChoice>()
  const [folders, setFolders] = useState<Folder[]>([])
  const [folderRules, setFolderRules] = useState<FolderRule[]>([])
  const [folderRulesDirty, setFolderRulesDirty] = useState(false)
  const [folderPreview, setFolderPreview] = useState<FolderRulePreview[]>()
  const [folderCheck, setFolderCheck] = useState('')
  const api = window.yogurt.templates
  const folderApi = window.yogurt.folders
  const loadRules = () => api.titleRules().then(setRules, () => setFailed(true))
  const loadFolders = () => Promise.all([folderApi.list().then(setFolders), folderApi.rules().then(setFolderRules)]).catch(() => setFailed(true))
  useEffect(() => {
    if (!api) return
    void api.list().then(setTemplates, () => setFailed(true))
    void loadRules()
    void loadFolders()
  }, [api])

  const perform = async (action: () => Promise<unknown>) => {
    setFailed(false)
    setBusy(true)
    try { await action(); setTemplates(await api.list()); await loadRules() }
    catch { setFailed(true) }
    finally { setBusy(false) }
  }
  const edit = (template?: SummaryTemplate, copy = false) => {
    setFailed(false)
    setEditor({ id: copy ? undefined : template?.id, fields: template ?? blank })
  }
  const change = (patch: Partial<TemplateFields>) => setEditor(current => current && { ...current, fields: { ...current.fields, ...patch } })
  const lines = (value: string) => value.split('\n').map(line => line.trim()).filter(Boolean)
  const selected = templates.find(template => template.id === editor?.id)

  const changeRule = (id: string, patch: Partial<TemplateTitleRule>) => {
    setRulesDirty(true)
    setRules(current => current.map(rule => rule.id === id ? { ...rule, ...patch } : rule))
  }
  const moveRule = (index: number, direction: -1 | 1) => {
    const to = index + direction
    if (to < 0 || to >= rules.length) return
    setRulesDirty(true)
    setRules(current => { const next = [...current]; [next[index], next[to]] = [next[to], next[index]]; return next })
  }
  const removeRule = (id: string) => { setRulesDirty(true); setRules(current => current.filter(rule => rule.id !== id)) }
  const addRule = () => {
    if (!templates.length) return
    setRulesDirty(true)
    setRules(current => [...current, { id: `new-${Date.now()}-${current.length}`, kind: 'contains', pattern: '', templateId: templates[0].id }])
  }
  const saveRules = async () => {
    setFailed(false)
    setBusy(true)
    try {
      if (!await api.saveTitleRules(rules)) throw new Error('rules')
      setRules(await api.titleRules())
      setRulesDirty(false)
    } catch { setFailed(true) }
    finally { setBusy(false) }
  }
  const rulesValid = rules.every(rule => rule.pattern.trim() && templates.some(template => template.id === rule.templateId) && (!rule.folderId || folders.some(folder => folder.id === rule.folderId)))
  const check = (title: string, minutes: string) => {
    setCheckTitle(title); setCheckMinutes(minutes)
    const ms = minutes.trim() ? Math.max(0, Number(minutes) || 0) * 60_000 : 0
    if (!api || !title.trim()) { setChecked(undefined); return }
    void api.checkTitle(title, ms).then(setChecked, () => setChecked(undefined))
  }

  const changeFolderRule = (id: string, patch: Partial<FolderRule>) => {
    setFolderRulesDirty(true)
    setFolderRules(current => current.map(rule => rule.id === id ? { ...rule, ...patch } : rule))
  }
  const moveFolderRule = (index: number, direction: -1 | 1) => {
    const to = index + direction
    if (to < 0 || to >= folderRules.length) return
    setFolderRulesDirty(true)
    setFolderRules(current => { const next = [...current]; [next[index], next[to]] = [next[to], next[index]]; return next })
  }
  const addFolderRule = () => {
    if (!folders.length) return
    setFolderRulesDirty(true)
    setFolderRules(current => [...current, { id: `new-${Date.now()}-${current.length}`, kind: 'contains', pattern: '', folderId: folders[0].id }])
  }
  const saveFolderRules = async () => {
    setFailed(false)
    setBusy(true)
    try {
      if (!await folderApi.saveRules(folderRules)) throw new Error('rules')
      setFolderRules(await folderApi.rules())
      setFolderRulesDirty(false)
      setFolderPreview(undefined)
    } catch { setFailed(true) }
    finally { setBusy(false) }
  }
  const folderRulesValid = folderRules.every(rule => rule.pattern.trim() && folders.some(folder => folder.id === rule.folderId))
  const folderMatch = folderCheck.trim() ? firstMatchingRule(folderRules, folderCheck) : undefined
  const matchedFolder = folderMatch && folders.find(folder => folder.id === folderMatch.folderId)
  const form = editor && <form className="grid gap-2 rounded-lg border border-line p-3" onSubmit={event => {
      event.preventDefault()
      if (busy) return
      void perform(async () => {
        await api.save({
          ...editor.fields,
          description: editor.fields.description?.trim(),
          participants: editor.fields.participants,
          rules: editor.fields.rules,
        }, editor.id)
        setEditor(undefined)
      })
    }}>
      {selected?.builtin && <p className="text-muted">{t('Saving keeps all template fields as your local version across app updates. Reset restores the current built-in version.')}</p>}
      <label>{t('Template name')}<input className={field} required maxLength={120} value={editor.fields.title} onChange={e => change({ title: e.target.value })} /></label>
      <label>{t('Template description')}<textarea className={field} rows={2} maxLength={500} value={editor.fields.description ?? ''} onChange={e => change({ description: e.target.value })} /></label>
      <label>{t('Template instructions')}<textarea className={field} rows={7} required maxLength={12000} value={editor.fields.prompt} onChange={e => change({ prompt: e.target.value })} /></label>
      <p className="text-muted">{t('Title rules are set in “Automatic template choice” above.')}</p>
      <p className="text-muted" data-testid="template-people-moved">{t('Participants and the participant count are now set in each title rule, together with its folder.')}</p>
      <label><input type="checkbox" checked={editor.fields.multiSession} onChange={e => change({ multiSession: e.target.checked })} /> {t('Separate conversations')}</label>
      <label><input type="checkbox" checked={editor.fields.recap} onChange={e => change({ recap: e.target.checked })} /> {t('Include a recording recap')}</label>
      <div className="flex flex-wrap gap-2">
        <button className={`${button} primary`} type="submit" disabled={busy}>{t('Save')}</button>
        <button className={button} type="button" disabled={busy} onClick={() => setEditor(undefined)}>{t('Cancel')}</button>
        {selected?.builtin && <button className={button} type="button" disabled={busy || !selected.customized} onClick={() => setResetId(selected.id)}>{t('Reset template')}</button>}
      </div>
    </form>

  return <section className="mt-5 grid gap-3" aria-label={t('Summary templates')}>
    <h3 className="font-medium" data-settings-item>{t('Summary templates')}</h3>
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

    <div className="grid gap-2 rounded-lg border border-line p-3" data-testid="template-title-rules">
      <h3 className="font-medium" data-settings-item>{t('Automatic template choice')}</h3>
      <p className="text-muted">{t('If the meeting title (calendar event title, otherwise meeting title) contains or matches a mask, use this template. The first match wins.')}</p>
      {rules.map((rule, index) => <div className="grid gap-2 rounded-md border border-line p-2" key={rule.id}>
        <div className="flex flex-wrap items-center gap-2">
          <select className={field} aria-label={t('Match kind')} value={rule.kind} onChange={e => changeRule(rule.id, { kind: e.target.value as TemplateTitleRule['kind'] })}>
            <option value="contains">{t('Contains')}</option>
            <option value="glob">{t('Mask')}</option>
          </select>
          <input className={`${field} min-w-40 flex-1`} aria-label={t('Title pattern')} maxLength={200} value={rule.pattern} onChange={e => changeRule(rule.id, { pattern: e.target.value })} />
          <select className={field} aria-label={t('Template')} value={rule.templateId} onChange={e => changeRule(rule.id, { templateId: e.target.value })}>
            {templates.map(template => <option key={template.id} value={template.id}>{template.title}</option>)}
          </select>
          <select className={field} aria-label={t('Folder')} value={rule.folderId ?? ''} onChange={e => changeRule(rule.id, { folderId: e.target.value || undefined })}>
            <option value="">{t('No folder')}</option>
            {folders.map(folder => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
          </select>
          <button className={button} type="button" disabled={busy || index === 0} onClick={() => moveRule(index, -1)}>{t('Move up')}</button>
          <button className={button} type="button" disabled={busy || index === rules.length - 1} onClick={() => moveRule(index, 1)}>{t('Move down')}</button>
          <button className={button} type="button" disabled={busy} onClick={() => removeRule(rule.id)}>{t('Delete')}</button>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <label className="min-w-48 flex-1">{t('Participants or groups, one per line')}
            <textarea className={field} rows={2} value={rule.participants?.join('\n') ?? ''} onChange={e => changeRule(rule.id, { participants: lines(e.target.value) })} />
          </label>
          <label>{t('Participant count')}
            <input className={`${field} w-24`} type="number" min={1} max={100} value={rule.peopleCount ?? ''} onChange={e => changeRule(rule.id, { peopleCount: e.target.value ? e.target.valueAsNumber : undefined })} />
          </label>
          <label className="flex items-center gap-1"><input type="checkbox" checked={rule.upperBound ?? false} onChange={e => changeRule(rule.id, { upperBound: e.target.checked })} /> {t('Count is an upper bound')}</label>
        </div>
      </div>)}
      <div className="flex flex-wrap gap-2">
        <button className={button} type="button" disabled={busy || !templates.length} onClick={addRule}>{t('Add rule')}</button>
        <button className={`${button} primary`} type="button" disabled={busy || !rulesDirty || !rulesValid} onClick={() => void saveRules()}>{t('Save rules')}</button>
      </div>
      <div className="grid gap-2 border-t border-line pt-2">
        <label>{t('Check a title')}
          <input className={field} maxLength={200} value={checkTitle} onChange={e => check(e.target.value, checkMinutes)} placeholder={t('Meeting title')} />
        </label>
        <label>{t('Duration, minutes')}
          <input className={`${field} w-24`} type="number" min={0} max={10_000} value={checkMinutes} onChange={e => check(checkTitle, e.target.value)} />
        </label>
        {checked && <p role="status" data-testid="template-title-check">{checked.title} · {templateChoiceHint({ title: checked.title, reason: checked.reason, ...(checked.rule ? { rule: checked.rule } : {}) })}</p>}
      </div>
    </div>

    <div className="grid gap-2 rounded-lg border border-line p-3" data-testid="folder-title-rules">
      <h3 className="font-medium" data-settings-item>{t('Automatic folder choice')}</h3>
      <p className="text-muted">{t('If the meeting title (calendar event title, otherwise meeting title) contains or matches a mask, add the meeting to this folder. The first match wins, and only meetings without a folder are filed.')}</p>
      {folderRules.map((rule, index) => <div className="flex flex-wrap items-center gap-2" key={rule.id}>
        <select className={field} aria-label={t('Match kind')} value={rule.kind} onChange={e => changeFolderRule(rule.id, { kind: e.target.value as FolderRule['kind'] })}>
          <option value="contains">{t('Contains')}</option>
          <option value="glob">{t('Mask')}</option>
        </select>
        <input className={`${field} min-w-40 flex-1`} aria-label={t('Title pattern')} maxLength={200} value={rule.pattern} onChange={e => changeFolderRule(rule.id, { pattern: e.target.value })} />
        <select className={field} aria-label={t('Folder')} value={rule.folderId} onChange={e => changeFolderRule(rule.id, { folderId: e.target.value })}>
          {folders.map(folder => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
        </select>
        <button className={button} type="button" disabled={busy || index === 0} onClick={() => moveFolderRule(index, -1)}>{t('Move up')}</button>
        <button className={button} type="button" disabled={busy || index === folderRules.length - 1} onClick={() => moveFolderRule(index, 1)}>{t('Move down')}</button>
        <button className={button} type="button" disabled={busy} onClick={() => { setFolderRulesDirty(true); setFolderRules(current => current.filter(item => item.id !== rule.id)) }}>{t('Delete')}</button>
      </div>)}
      <div className="flex flex-wrap gap-2">
        <button className={button} type="button" disabled={busy || !folders.length} onClick={addFolderRule}>{t('Add rule')}</button>
        <button className={`${button} primary`} type="button" disabled={busy || !folderRulesDirty || !folderRulesValid} onClick={() => void saveFolderRules()}>{t('Save rules')}</button>
        <button className={button} type="button" disabled={busy || folderRulesDirty} onClick={() => void folderApi.previewRules().then(setFolderPreview, () => setFailed(true))}>{t('Apply to existing meetings')}</button>
      </div>
      {folderPreview && (folderPreview.length
        ? <div className="grid gap-1" role="status">
            {folderPreview.map(item => <span key={item.folderId}>{t('Will add {n} meetings to “{folder}”', { n: item.count, folder: item.folderName })}</span>)}
            <button className={`${button} primary`} type="button" disabled={busy} onClick={() => void folderApi.applyRules().then(() => { setFolderPreview(undefined); void loadFolders() }, () => setFailed(true))}>{t('Apply')}</button>
          </div>
        : <p role="status">{t('No meetings to add.')}</p>)}
      <div className="grid gap-2 border-t border-line pt-2">
        <label>{t('Check a title')}
          <input className={field} maxLength={200} value={folderCheck} onChange={e => setFolderCheck(e.target.value)} placeholder={t('Meeting title')} />
        </label>
        {folderCheck.trim() && <p role="status" data-testid="folder-title-check">{matchedFolder && folderMatch ? t('“{folder}” by rule “{pattern}”', { folder: matchedFolder.name, pattern: folderMatch.pattern }) : t('No folder rule matches.')}</p>}
      </div>
    </div>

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
