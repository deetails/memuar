import { settingsSections } from '../../shared/routes'
import { t } from '../../shared/i18n'
import { AudioLines, Bell, Download, FileText, FlaskConical, Link, SlidersHorizontal, MaskIcon } from './components/Icons'

export const sections = {
  general: { label: () => t('General'), icon: SlidersHorizontal },
  notifications: { label: () => t('Notifications'), icon: Bell },
  recording: { label: () => t('Recording & notes'), icon: AudioLines },
  summaries: { label: () => t('Summaries'), icon: FileText },
  connections: { label: () => t('Connections'), icon: Link },
  storage: { label: () => t('Storage & backup'), icon: Download },
  mask: { label: () => t('Name mask'), icon: MaskIcon },
  // things still being worked on, each a switch (shared/beta.ts)
  beta: { label: () => t('Beta'), icon: FlaskConical },
}

export function sectionFor(focus?: string) {
  if (focus === 'calendar') return 'connections'
  if (focus === 'recordings' || focus === 'import') return 'storage'
  if (focus === 'notes-model') return 'recording'
  if (focus === 'summary' || focus === 'summaries') return 'summaries'
  return settingsSections.find(id => id === focus) ?? 'general'
}
