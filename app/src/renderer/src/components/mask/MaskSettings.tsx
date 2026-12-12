import { useCallback, useEffect, useRef, useState } from 'react'
import { LOCALES, t } from '../../../../shared/i18n'
import { language } from '../../../../shared/i18n'
import { productName } from '../../../../shared/project'
import type { MaskStatus } from '../../../../shared/mask/api'
import { dictionaryNotice } from '../../../../shared/mask/dictionaries'
import { codeOf } from '../../../../shared/mask/codes'
import { tableCountsLine } from './maskUi'
import { MaskDetails } from './MaskDetails'
import { MaskIntro } from './MaskIntro'
import { SettingsToggle } from '../SettingsToggle'
import { LoadingContent } from '../LoadingContent'
import { Modal, ModalClose } from '../Modal'
import { ChevronDown, X } from '../Icons'
import { osWords } from '../../keys'

/** the language the codes are written in, as the person picked it ('app' resolved to the interface's) */
const effectiveCodeLanguage = (codeLanguage: string): string => (codeLanguage === 'app' ? (language() === 'ru' ? 'ru' : 'en') : codeLanguage === 'ru' ? 'ru' : 'en')

/**
 * Settings → Маска имён: the master switch (its own card), the first-run dialog on the first turn-on, and the
 * mask's own rows — code language, amounts, doubtful findings, dictionaries, keep-words and the code table.
 * Everything below the switch stays hidden while the switch is off, so a clean install shows nothing but the
 * switch. On this screen the table only ever appears through the person's own click on «Открыть».
 */
export function MaskSettings() {
  const [status, setStatus] = useState<MaskStatus>()
  const [introOpen, setIntroOpen] = useState(false)
  const [word, setWord] = useState('')
  const [noticeOpen, setNoticeOpen] = useState(false)
  const [tableOpen, setTableOpen] = useState(false)
  const [failed, setFailed] = useState(false)
  const refresh = useCallback(() => { void window.yogurt.mask.status().then(setStatus, () => setFailed(true)) }, [])
  useEffect(() => { refresh() }, [refresh])
  /** every settings write goes through one path, so a refused change still shows the truth */
  const apply = async (patch: Parameters<typeof window.yogurt.mask.setSettings>[0]) => {
    const r = await window.yogurt.mask.setSettings(patch)
    if (r.ok) setStatus(r.status)
    else { setFailed(true); refresh() }
  }
  const on = !!status?.enabled
  const available = status?.available ?? true
  const toggle = () => {
    if (!status) return
    if (!on) {
      // the dialog with the four caveats comes first; the switch itself only turns on after «Понятно»
      if (!status.introAccepted) { setIntroOpen(true); return }
      void apply({ enabled: true })
    } else void apply({ enabled: false })
  }
  const acceptIntro = async () => {
    setIntroOpen(false)
    await window.yogurt.mask.acceptIntro(status?.introVersion ?? 1)
    await apply({ enabled: true })
  }
  const addWord = async () => {
    const clean = word.replace(/\s+/g, ' ').trim()
    if (!clean) return
    setWord('')
    const r = await window.yogurt.mask.addKeepWord(clean)
    if (r.ok) setStatus(r.status)
  }
  const removeWord = async (w: string) => {
    const r = await window.yogurt.mask.removeKeepWord(w)
    if (r.ok) setStatus(r.status)
  }
  const appLanguage = LOCALES.find((l) => l.id === language())?.name ?? 'English'
  const code = codeOf('person', 1, effectiveCodeLanguage(status?.settings.codeLanguage ?? 'app'))
  const languages = status?.languages ?? []
  return (
    <>
      <p data-testid="settings-mask-intro" className="settings-description settings-beta-intro">
        {t('Optional, off by default. The mask replaces names, companies and contacts with codes before you yourself send the text to an AI service; the table stays on this computer.')}
      </p>
      <LoadingContent pending={!status} testId="mask-settings-loading">
        <div data-testid="settings-mask" className="settings-group settings-mask-card">
          <div className="settings-row">
            <div className="settings-row-copy">
              <p className="settings-label">{t('Show mask items')}</p>
              <p id="settings-mask-toggle-description" className="settings-description">
                {available
                  ? t('Off by default. Turn it on — the Share menu gains “Copy with mask…”, “Export Markdown with mask…” and “Restore names from the clipboard…”, and the mask settings below become available.')
                  : t('The mask cannot be turned on: the system key storage is unavailable on this computer.')}
              </p>
            </div>
            <SettingsToggle data-testid="settings-mask-toggle" role="switch" aria-checked={on} disabled={!available}
              aria-label={t('Show mask items')} aria-describedby="settings-mask-toggle-description" onClick={toggle}
              className="settings-toggle"><span className="settings-toggle-knob" /></SettingsToggle>
          </div>
          {status && !on && available && <p data-testid="settings-mask-hidden" className="settings-description settings-mask-hidden">
            {t('The other mask settings stay hidden while this switch is off.')}
          </p>}
        </div>
        {on && status && <>
          <div className="settings-group">
            <div className="settings-row">
              <div className="settings-row-copy">
                <label htmlFor="settings-mask-code-language" className="settings-label">{t('Code language')}</label>
                <p id="settings-mask-code-language-description" className="settings-description">
                  {t('The default is the app’s language. Changing the language does not break “Restore names”: the code table keeps the mapping regardless of the code language.')}
                </p>
              </div>
              <span className="settings-select-wrap">
                <select id="settings-mask-code-language" data-testid="settings-mask-code-language" aria-describedby="settings-mask-code-language-description"
                  className="settings-select" value={status.settings.codeLanguage} onChange={(e) => void apply({ codeLanguage: e.target.value })}>
                  <option value="app">{t('Same as the app ({language})', { language: appLanguage })}</option>
                  {LOCALES.map((l) => <option key={l.id} value={l.id} lang={l.id}>{l.name}</option>)}
                </select>
                <ChevronDown size={14} aria-hidden="true" />
              </span>
              <code data-testid="settings-mask-code-sample" className="mask-code-sample">{code}</code>
            </div>
            <div className="settings-row">
              <div className="settings-row-copy">
                <p className="settings-label">{t('Show amounts')}</p>
                <p id="settings-mask-amounts-description" className="settings-description">
                  {t('On — amounts stay in the text. Off — each is replaced by the code [Amount-1].')}
                </p>
              </div>
              <SettingsToggle data-testid="settings-mask-amounts" role="switch" aria-checked={status.settings.showAmounts}
                aria-label={t('Show amounts')} aria-describedby="settings-mask-amounts-description"
                onClick={() => void apply({ showAmounts: !status.settings.showAmounts })}
                className="settings-toggle"><span className="settings-toggle-knob" /></SettingsToggle>
            </div>
            <div className="settings-row">
              <div className="settings-row-copy">
                <p className="settings-label">{t('When something doubtful is found')}</p>
                <p id="settings-mask-doubtful-description" className="settings-description">
                  {t('“Ask” — highlight it on the review screen and offer “Hide” or “Keep”.')}
                </p>
              </div>
              <div data-testid="settings-mask-doubtful" role="radiogroup" aria-describedby="settings-mask-doubtful-description" className="mask-choice">
                <button type="button" data-testid="settings-mask-doubtful-ask" role="radio" aria-checked={status.settings.doubtful === 'ask'}
                  onClick={() => void apply({ doubtful: 'ask' })} className={status.settings.doubtful === 'ask' ? 'mask-choice-on' : ''}>{t('Ask')}</button>
                <button type="button" data-testid="settings-mask-doubtful-cut" role="radio" aria-checked={status.settings.doubtful === 'cut'}
                  onClick={() => void apply({ doubtful: 'cut' })} className={status.settings.doubtful === 'cut' ? 'mask-choice-on' : ''}>{t('Cut the line')}</button>
              </div>
            </div>
          </div>
          <div className="settings-group">
            <div className="settings-row">
              <div className="settings-row-copy">
                <p className="settings-label">{t('Name dictionaries')}</p>
                <p className="settings-description">{t('Each language is a separate dictionary file; a new language is added without a code change.')}</p>
                <p className="settings-description mask-dictionary-languages" data-testid="settings-mask-dictionaries">
                  {languages.map((id) => LOCALES.find((l) => l.id === id)?.name ?? id).join(', ')}
                  {' · '}
                  <button type="button" data-testid="settings-mask-notice" className="ghost-btn" onClick={() => setNoticeOpen(true)}>
                    {t('Dictionaries: sources and licenses (NOTICE)')}
                  </button>
                </p>
              </div>
            </div>
            <div className="settings-row settings-mask-words">
              <div className="settings-row-copy">
                <p className="settings-label">{t('Never hide (my words)')}</p>
                <p id="settings-mask-words-description" className="settings-description">{t('Brands and words that must stay. Your additions are kept only on this computer.')}</p>
                <ul data-testid="settings-mask-words" className="mask-words" aria-describedby="settings-mask-words-description">
                  {status.settings.keepWords.map((w) => <li key={w}>
                    {w}
                    <button type="button" aria-label={t('Remove')} onClick={() => void removeWord(w)} className="ghost-btn mask-word-remove"><X size={11} aria-hidden="true" /></button>
                  </li>)}
                </ul>
              </div>
              <div className="mask-words-add">
                <input data-testid="settings-mask-word" value={word} maxLength={100} placeholder={t('Add a word')} aria-label={t('Add a word')}
                  onChange={(e) => setWord(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void addWord() }} className="settings-name-field mask-words-input" />
                <button type="button" data-testid="settings-mask-word-add" disabled={!word.trim()} onClick={() => void addWord()} className="workspace-button settings-action">{t('Add')}</button>
              </div>
            </div>
            <div className="settings-row">
              <div className="settings-row-copy">
                <p className="settings-label">{t('Code table')}</p>
                <p className="settings-description">{tableCountsLine(status.counts)}</p>
                <p className="settings-description">{osWords({
                  mac: t('The code table is encrypted and stays on this computer; the key lives in the system key storage{where}. It never enters exports, the clipboard or autosave. One person gets one code across all meetings.', { where: t(' (macOS Keychain)') }),
                  windows: t('The code table is encrypted and stays on this computer; the key lives in the system key storage{where}. It never enters exports, the clipboard or autosave. One person gets one code across all meetings.', { where: t(' (Windows Credential Manager)') }),
                  linux: t('The code table is encrypted and stays on this computer; the key lives in the system key storage{where}. It never enters exports, the clipboard or autosave. One person gets one code across all meetings.', { where: '' }),
                })}</p>
              </div>
              <button type="button" data-testid="settings-mask-table-open" onClick={() => setTableOpen(true)} className="workspace-button settings-action">{t('Open')}</button>
            </div>
          </div>
          <p className="settings-privacy" data-testid="settings-mask-footer">
            {t('The mask helps lower the risk. {app} sends nothing itself.', { app: productName })}
          </p>
          <MaskDetails />
        </>}
        {failed && <p role="alert" className="settings-description text-danger">{t("Couldn't save your changes")}</p>}
      </LoadingContent>
      {introOpen && <MaskIntro version={status?.introVersion ?? 1} onAccept={acceptIntro} onCancel={() => setIntroOpen(false)} />}
      {noticeOpen && <MaskNotice onClose={() => setNoticeOpen(false)} />}
      {tableOpen && <MaskTable onClose={() => setTableOpen(false)} />}
    </>
  )
}

/** the dictionary sources and licenses (NOTICE) as a read-only modal */
function MaskNotice({ onClose }: { onClose(): void }) {
  return (
    <Modal testId="mask-notice" title={t('Dictionaries: sources and licenses (NOTICE)')} onCancel={onClose}>
      <div data-testid="mask-notice-body" className="mask-notice">{dictionaryNotice()}</div>
      <div className="modal-actions">
        <ModalClose data-testid="mask-notice-close" data-dialog-cancel className="workspace-button">{t('Close')}</ModalClose>
      </div>
    </Modal>
  )
}

/** the code table, read-only: code → value, with a search field; the rows arrive only on this explicit open */
function MaskTable({ onClose }: { onClose(): void }) {
  const [entries, setEntries] = useState<Array<{ code: string; category: string; value: string }> | undefined>()
  const [query, setQuery] = useState('')
  const [failed, setFailed] = useState(false)
  const search = useRef<HTMLInputElement>(null)
  useEffect(() => {
    void window.yogurt.mask.table().then((r) => { if (r.ok) setEntries(r.entries); else setFailed(true) }, () => setFailed(true))
  }, [])
  useEffect(() => { search.current?.focus() }, [])
  const term = query.trim().toLocaleLowerCase()
  const rows = (entries ?? []).filter((e) => !term || e.code.toLocaleLowerCase().includes(term) || e.value.toLocaleLowerCase().includes(term))
  return (
    <Modal testId="mask-table" title={t('Code table')} onCancel={onClose}>
      <div className="mask-table">
        <div className="workspace-search mask-table-search">
          <input ref={search} type="text" data-testid="mask-table-search" aria-label={t('Search…')} placeholder={t('Search…')}
            autoComplete="off" spellCheck={false} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div data-testid="mask-table-rows" className="mask-table-rows" role="table" aria-live="polite">
          {failed && <p role="alert" className="settings-description text-danger">{t('The mask cannot be turned on: the system key storage is unavailable on this computer.')}</p>}
          {rows.map((e) => <div key={e.code} data-testid="mask-table-row" className="mask-table-row" role="row">
            <code className="mask-code-sample">{e.code}</code>
            <span className="mask-table-value">{e.value || '—'}</span>
          </div>)}
        </div>
      </div>
      <div className="modal-actions">
        <ModalClose data-testid="mask-table-close" data-dialog-cancel className="workspace-button">{t('Close')}</ModalClose>
      </div>
    </Modal>
  )
}
