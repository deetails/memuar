import { _electron as electron, expect, test } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const main = join(import.meta.dirname, '../out/main/index.js')

for (const language of ['ru-RU', 'en-US', 'de-DE', 'fr-FR']) {
  test(`recording rules links wrap without horizontal overflow at the smallest window (${language})`, async ({}, testInfo) => {
    const userData = mkdtempSync(join(tmpdir(), 'yogurt-onboarding-layout-'))
    const app = await electron.launch({ args: [main], env: {
      ...process.env, YOGURT_FAKE: '1', YOGURT_USER_DATA: userData,
      YOGURT_FAKE_PERMISSIONS: 'unknown', YOGURT_FAKE_CALENDAR: 'notDetermined',
      YOGURT_SYSTEM_LANGUAGES: language,
    } })
    try {
      const page = await app.firstWindow()
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(720, 520))
      await expect(page.getByTestId('intro-page')).toBeVisible()
      await page.getByTestId('intro-next').click()
      const rules = page.getByTestId('recording-rules')
      await expect(rules).toBeVisible()
      const side = (await rules.locator('.ob-side').boundingBox())!
      const links = (await rules.locator('.ob-rules-links').boundingBox())!
      const button = (await page.getByTestId('rules-next').boundingBox())!
      expect(await rules.locator('.ob-side').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
      expect(links.x).toBeGreaterThanOrEqual(side.x)
      expect(links.x + links.width).toBeLessThanOrEqual(side.x + side.width + 0.5)
      expect(links.y).toBeGreaterThanOrEqual(button.y + button.height)
      await page.screenshot({ path: testInfo.outputPath(`recording-rules-${language}.png`), animations: 'disabled' })

      await page.getByTestId('rules-next').click()
      const templates = page.getByTestId('summary-templates-onboarding')
      await expect(templates).toBeVisible()
      await expect(templates.getByTestId('step-reason')).toContainText(language.startsWith('ru') ? 'Настройки → Сводки' : 'Settings → Summaries')
      await expect(templates.locator('.ob-template-row')).toHaveCount(7)
      await expect(templates.locator('.ob-template-rule')).toHaveCount(2)
      await expect(templates.locator('.ob-template-more')).toBeVisible()
      await page.screenshot({ path: testInfo.outputPath(`summary-templates-${language}.png`), animations: 'disabled' })
    } finally { await app.close() }
  })
}
