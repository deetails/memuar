import { useEffect, useState } from 'react'
import { language, t } from '../../../shared/i18n'
import type { FoundOnDisk, LocalModel, ModelBlock, ModelInventory } from '../../../shared/models'
import { downloadSpeed, notesPercent } from '../notesSetup'
import { LoadingContent } from './LoadingContent'
import { Modal, ModalClose } from './Modal'
import { InlineError } from './InlineError'
import { foundSize } from './FoundModelsDialog'
import { Folder } from './Icons'

export function modelSize(bytes: number) {
  const unit = bytes >= 1e9 ? 'gigabyte' : bytes >= 1e6 ? 'megabyte' : bytes >= 1e3 ? 'kilobyte' : 'byte'
  const divisor = bytes >= 1e9 ? 1e9 : bytes >= 1e6 ? 1e6 : bytes >= 1e3 ? 1e3 : 1
  return new Intl.NumberFormat(language(), { style: 'unit', unit, unitDisplay: 'short', maximumFractionDigits: 1 }).format(bytes / divisor)
}

const modelName = (model: LocalModel) => model.id === 'unfinished' ? t('Unfinished downloads') : model.name
const blockedCopy = (reason: ModelBlock) => ({
  'in-use': t('Memuar is using this model, so it can’t be removed.'),
  downloading: t('This download needs to finish before you can remove it.'),
  busy: t('Memuar is preparing models, so they can’t be removed yet.'),
})[reason]

export function ModelsSettings() {
  const [inventory, setInventory] = useState<ModelInventory>()
  const [failed, setFailed] = useState(false)
  const [selected, setSelected] = useState<LocalModel>()
  const [folder, setFolder] = useState<string | null>(null)
  const [foundOnDisk, setFoundOnDisk] = useState<FoundOnDisk[]>()
  const [copyingId, setCopyingId] = useState<string>()
  const [stoppingId, setStoppingId] = useState<string>()
  useEffect(() => {
    let stopped = false, timer: ReturnType<typeof setTimeout>
    const refresh = async () => {
      try {
        const next = await window.yogurt.models.list()
        if (!stopped) { setInventory(next); setFailed(false) }
      } catch { if (!stopped) setFailed(true) }
      finally { if (!stopped) timer = setTimeout(() => void refresh(), 1000) }
    }
    void refresh()
    return () => { stopped = true; clearTimeout(timer) }
  }, [])
  // the folder with models that are already on this computer
  useEffect(() => {
    let stopped = false
    void window.yogurt.models.folder().then(f => { if (!stopped) setFolder(f) }).catch(() => { if (!stopped) setFolder(null) })
    return () => { stopped = true }
  }, [])
  // catalog models that Molva found on this computer but not in its own folder: you can use them without downloading
  useEffect(() => {
    let stopped = false
    void window.yogurt.models.found().then(f => { if (!stopped) setFoundOnDisk(f.models) }).catch(() => { if (!stopped) setFoundOnDisk([]) })
    return () => { stopped = true }
  }, [])
  // A confirmation stays current if a download finishes or a model becomes needed while it is open.
  const confirming = selected && (inventory?.models.find(m => m.id === selected.id) ?? selected)
  const useFromDisk = async (id: string) => {
    setCopyingId(id)
    try {
      await window.yogurt.models.useFromDisk(id)
      const next = await window.yogurt.models.list()
      setInventory(next)
      const nextFound = await window.yogurt.models.found()
      setFoundOnDisk(nextFound.models)
    } catch { }
    finally { setCopyingId(undefined) }
  }
  const findModels = async () => {
    try { const next = await window.yogurt.models.found(); setFoundOnDisk(next.models) } catch { }
  }
  const stopDownload = async (id: string) => {
    setStoppingId(id)
    try {
      await window.yogurt.models.stop(id)
      const next = await window.yogurt.models.list()
      setInventory(next)
    } finally { setStoppingId(undefined) }
  }
  return <section aria-labelledby="models-heading" data-testid="settings-models">
    <div className="settings-models-heading">
      <h2 id="models-heading" className="settings-section-heading">{t('Models')}</h2>
      {inventory && <span className="settings-description settings-model-size">{t('{size} on disk', { size: modelSize(inventory.bytes) })}</span>}
    </div>
    {failed && <p role="alert" className="settings-description">{t('Memuar couldn’t read the model files.')}</p>}
    <LoadingContent pending={!inventory && !failed} skeleton={<div className="settings-group"><div className="settings-row"><div className="settings-row-copy"><p className="settings-label">{t('Models')}</p><p className="settings-description">{t('Writes summaries and answers questions.')}</p></div></div></div>}>
      {inventory && <div className="settings-group">
        {inventory.models.length ? inventory.models.map(model => {
          const name = modelName(model)
          const progress = model.fraction === undefined ? undefined : Math.floor(model.fraction * 100)
          return <div key={model.id} className="settings-row settings-model-row">
            <div className="settings-row-copy">
              <p className="settings-label settings-model-name" title={name}>{name}</p>
              <p className="settings-description">{t(model.purpose)}</p>
              <p className="settings-description settings-model-size">{modelSize(model.bytes)}{model.inUse ? <> · {t('In use')}</> : model.blocked === 'busy' ? <> · {t('Preparing…')}</> : null}</p>
              {progress !== undefined && <>
                <p className="settings-description">{t('Downloading · {percent}', { percent: notesPercent(model.fraction!) })}{model.speed !== undefined && ` · ${downloadSpeed(model.speed)}`}</p>
                <div className="notes-download-progress" role="progressbar" aria-label={name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
                  <span style={{ width: `${progress}%` }} />
                </div>
              </>}
            </div>
            <div className="settings-row-actions">
              {model.blocked === 'downloading' && model.cancellable && <button className="workspace-button settings-action" disabled={stoppingId === model.id} onClick={() => void stopDownload(model.id)}>{stoppingId === model.id ? t('Stopping…') : t('Stop')}</button>}
              {!model.blocked && <button className="workspace-button settings-action" aria-label={t('Remove {name}', { name })} onClick={() => setSelected(model)}>{t('Remove')}</button>}
            </div>
          </div>
        }) : <p className="settings-row settings-description">{t('No downloaded models on this computer.')}</p>}
      </div>}
      {foundOnDisk && foundOnDisk.length > 0 && <div className="settings-group mt-3" data-testid="models-found-on-disk">
        <div className="settings-row settings-row-inline">
          <div className="settings-row-copy">
            <p className="settings-label">{t('Found on this computer')}</p>
            <p className="settings-description">{t('These models can be used without downloading them again.')}</p>
          </div>
          <button className="workspace-button settings-action" onClick={() => void findModels()}>{t('Find models on disk')}</button>
        </div>
        {foundOnDisk.map(model => {
          if (inventory?.models.some(m => m.id === model.id)) return null
          const busy = copyingId === model.id
          return <div key={model.id} className="settings-row settings-model-row">
            <div className="settings-row-copy">
              <p className="settings-label settings-model-name" title={model.name}>{model.name}</p>
              <p className="settings-description">{model.source}</p>
              <p className="settings-description settings-model-size">{foundSize(model.bytes)}</p>
            </div>
            <button className="workspace-button settings-action" disabled={busy} onClick={() => void useFromDisk(model.id)}>{busy ? t('Copying…') : t('Use from disk')}</button>
          </div>
        })}
        {foundOnDisk.every(m => inventory?.models.some(i => i.id === m.id)) && <p className="settings-description settings-model-size">{t('No other models on this computer.')}</p>}
      </div>}
    </LoadingContent>
    <ModelsFolder folder={folder} onFolder={setFolder} />
    {confirming && <RemoveModel model={confirming} onCancel={() => setSelected(undefined)} onRemoved={() => {
      setInventory(current => current && { models: current.models.filter(m => m.id !== confirming.id), bytes: current.bytes - confirming.bytes })
      setSelected(undefined)
    }} />}
  </section>
}

/** The folder with models that are already on this computer: Molva looks for models here before it downloads anything. */
function ModelsFolder({ folder, onFolder }: { folder: string | null; onFolder(folder: string | null): void }) {
  const [busy, setBusy] = useState(false)
  const choose = async () => {
    setBusy(true)
    try { onFolder(await window.yogurt.models.chooseFolder()) } catch { onFolder(folder) } finally { setBusy(false) }
  }
  const clear = async () => {
    setBusy(true)
    try { onFolder(await window.yogurt.models.clearFolder()) } catch { onFolder(folder) } finally { setBusy(false) }
  }
  return <div data-testid="models-folder" className="settings-group mt-3">
    <div className="settings-row settings-row-inline">
      <span className="settings-permission-icon"><Folder size={17} aria-hidden="true" /></span>
      <div className="settings-row-copy">
        <p className="settings-label">{t('Models folder')}</p>
        <p className="settings-description">{t('Memuar looks for models here before it downloads them.')}</p>
        {folder && <p data-testid="models-folder-path" title={folder} className="settings-label settings-path"><bdi dir="ltr">{folder}</bdi></p>}
      </div>
      <div className="settings-row-actions">
        {folder && <button data-testid="models-folder-clear" disabled={busy} onClick={() => void clear()} className="workspace-button settings-action">{t('Forget')}</button>}
        <button data-testid="models-folder-choose" disabled={busy} onClick={() => void choose()} className="workspace-button settings-action">{folder ? t('Change') : t('Choose…')}</button>
      </div>
    </div>
  </div>
}

function RemoveModel({ model, onCancel, onRemoved }: { model: LocalModel; onCancel(): void; onRemoved(): void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const remove = async () => {
    setBusy(true); setError(undefined)
    try {
      const result = await window.yogurt.models.remove(model.id)
      if (result === 'removed' || result === 'missing') { onRemoved(); return }
      setError(result === 'failed' ? t('Memuar couldn’t remove these files.') : blockedCopy(result))
    } catch { setError(t('Memuar couldn’t remove these files.')) }
    finally { setBusy(false) }
  }
  return <Modal testId="model-remove-confirm" role="alertdialog" title={t('Remove “{name}”?', { name: modelName(model) })}
    description={model.blocked ? blockedCopy(model.blocked) : model.id === 'unfinished'
      ? t('Your models keep working, and unfinished downloads restart if needed.')
      : t('Your current models keep working, and Memuar downloads this one again if needed.')}
    onCancel={onCancel} busy={busy}>
    {error && <InlineError testId="model-remove-error" className="inline-error-in-dialog"><span>{error}</span></InlineError>}
    <div className="modal-actions">
      {!model.blocked && <button className="modal-button danger" disabled={busy} onClick={() => void remove()}>{busy ? t('Removing…') : t('Remove')}</button>}
      <ModalClose data-dialog-cancel className="workspace-button" disabled={busy}>{model.blocked ? t('Close') : t('Cancel')}</ModalClose>
    </div>
  </Modal>
}
