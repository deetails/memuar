import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { isAppRoute, settingsRoute, settingsSections } from '../src/shared/routes'
import { sectionFor, sections } from '../src/renderer/src/settingsSections'
import { Settings } from '../src/renderer/src/screens/Settings'

const bridge = () => ({ matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }), yogurt: { os: 'darwin', capabilities: {}, settings: {}, templates: {}, folders: {} } })
const render = (focus: string) => {
  vi.stubGlobal('window', bridge())
  return renderToStaticMarkup(createElement(Settings, { focus }))
}
afterEach(() => vi.unstubAllGlobals())

describe('Settings → Summaries', () => {
  it('is its own section between Recording & notes and Connections, at /settings/summaries', () => {
    expect(settingsSections).toEqual(['general', 'notifications', 'recording', 'summaries', 'connections', 'storage', 'mask', 'beta'])
    expect(settingsRoute('summaries')).toBe('/settings/summaries')
    expect(isAppRoute('/settings/summaries')).toBe(true)
    expect(sectionFor('summaries')).toBe('summaries')
    expect(sections.summaries.label()).toBe('Summaries')
  })

  it('keeps the old summary address and the singular deep link on the new section', () => {
    expect(isAppRoute('/settings/summary')).toBe(true)
    expect(sectionFor('summary')).toBe('summaries')
  })

  it('draws the summary timing, templates, automatic title and folder rules, and the Markdown credit', () => {
    const summaries = render('summaries')
    expect(summaries).toContain('data-settings-section="summaries"')
    expect(summaries).toContain('for="settings-summary-timing"')
    expect(summaries).toContain('for="recording-credit"')
    for (const id of ['template-title-rules', 'folder-title-rules']) expect(summaries).toContain(`data-testid="${id}"`)
    expect(summaries).toContain('data-settings-item')
    expect(summaries).toContain('Automatic template choice')
    expect(summaries).toContain('Automatic folder choice')
  })

  it('leaves recording, microphone, name and transcription in Recording & notes', () => {
    const recording = render('recording')
    for (const id of ['settings-transcription-timing', 'settings-name']) expect(recording).toContain(`for="${id}"`)
    expect(recording).toContain('data-testid="autostop-toggle"')
    expect(recording).toContain('Microphone')
    expect(recording).not.toContain('for="settings-summary-timing"')
    expect(recording).not.toContain('for="recording-credit"')
    expect(recording).not.toContain('data-testid="template-title-rules"')
  })
})
