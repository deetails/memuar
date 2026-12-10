import { useEffect, useState } from 'react'
import { LoadingContent } from './LoadingContent'
import { SettingsToggle } from './SettingsToggle'
import { GigaamModelStatus } from './GigaamModelStatus'
import { AudioLines } from './Icons'
import { t } from '../../../shared/i18n'

/**
 * Settings → Recording & notes → Language: GigaAM reads Russian recordings after a meeting.
 * It is on by itself for Russian; the switch turns it off (and that is remembered).
 */
export function GigaamSetting() {
  const [on, setOn] = useState<boolean>()
  const [size, setSize] = useState<number>()
  useEffect(() => {
    const load = () => void window.yogurt.settings.get().then((p) => { setOn(p.gigaam); setSize(p.gigaamSizeMb) })
    load()
    // the interface's language can decide whether GigaAM is on, and the spoken language can be picked above
    window.addEventListener('focus', load)
    const off = window.yogurt.settings.onLanguage(() => load())
    const offState = window.yogurt.settings.onGigaamState((next) => setOn(next))
    return () => { window.removeEventListener('focus', load); off(); offState() }
  }, [])
  return <LoadingContent pending={on === undefined}><div className="settings-row" data-testid="settings-gigaam">
    <span className="settings-permission-icon"><AudioLines size={17} aria-hidden="true" /></span>
    <div className="settings-row-copy">
      <label htmlFor="settings-gigaam" className="settings-label">{t('Russian: GigaAM')}</label>
      <p id="settings-gigaam-description" data-testid="settings-gigaam-description" className="settings-description">
        {t('After a meeting, Memuar transcribes saved recordings in Russian with GigaAM, a speech model that makes fewer mistakes in Russian. It all happens on this computer. Turning this on downloads a model, about {size} MB.', { size: size ?? 0 })}
      </p>
      {on && <GigaamModelStatus />}
    </div>
    <SettingsToggle id="settings-gigaam" data-testid="settings-gigaam-toggle" role="switch" aria-checked={!!on} aria-describedby="settings-gigaam-description"
      disabled={on === undefined} className="settings-toggle" onClick={() => {
        if (on === undefined) return
        const next = !on
        return window.yogurt.settings.setGigaam(next).then(() => setOn(next))
      }}><span className="settings-toggle-knob" /></SettingsToggle>
  </div></LoadingContent>
}
