import { openFromCorner } from './cornerNavigation'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * GigaAM in Settings → Recording & notes → Language: on by itself for Russian, out of Beta, and the size
 * comes from the model that is picked.
 */
const main = join(import.meta.dirname, '../out/main/index.js')

async function launch(userData = mkdtempSync(join(tmpdir(), 'yogurt-gigaam-')), system?: string) {
  const app = await electron.launch({ args: [main], env: { ...process.env, YOGURT_FAKE: '1', YOGURT_USER_DATA: userData, ...(system ? { YOGURT_SYSTEM_LANGUAGES: system } : {}) } })
  const page = await app.firstWindow()
  await expect(page.getByTestId('home')).toBeVisible()
  return { app, page, userData }
}
const settings = (userData: string) => {
  const file = join(userData, 'settings.json')
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
}

test('GigaAM is in Recording & notes, not in Beta, and says how big the model is', async () => {
  const { app, page, userData } = await launch()
  try {
    await openFromCorner(page, 'settings-open', 'recording')
    const row = page.getByTestId('settings-gigaam')
    await expect(row).toBeVisible()
    // right under the spoken language, in the Language block
    const block = page.getByTestId('settings-language')
    await expect(block.getByTestId('settings-gigaam')).toBeVisible()
    await expect(block.getByTestId('settings-spoken')).toBeVisible()
    // the size comes from the model (v4: 247 MB), not from a number in the text
    await expect(page.getByTestId('settings-gigaam-description')).toContainText('about 247 MB')
    await expect(page.getByTestId('settings-gigaam-description')).not.toContainText('230 MB')
    await page.getByTestId('settings-nav-beta').click()
    await expect(page.getByTestId('settings-page-beta')).toContainText('Tell speakers apart')
    await expect(page.getByTestId('settings-page-beta')).not.toContainText('GigaAM')
    // nothing is written down while it is only on by itself
    expect(settings(userData).gigaam).toBeUndefined()
  } finally { await app.close() }
})

test('a Russian interface: GigaAM is on, and turning it off is remembered', async () => {
  const { app, page, userData } = await launch(undefined, 'ru-RU')
  try {
    await openFromCorner(page, 'settings-open', 'recording')
    const toggle = page.getByTestId('settings-gigaam-toggle')
    await expect(toggle).toHaveAttribute('aria-checked', 'true')
    // a Russian interface writes the spoken language down once, so the meetings are Russian
    await expect.poll(() => settings(userData).spoken).toBe('ru')
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-checked', 'false')
    // off is written as false, so it stays off
    await expect.poll(() => settings(userData).gigaam).toBe(false)
  } finally { await app.close() }

  // and it is still off after a restart
  const b = await launch(userData, 'ru-RU')
  try {
    await openFromCorner(b.page, 'settings-open', 'recording')
    await expect(b.page.getByTestId('settings-gigaam-toggle')).toHaveAttribute('aria-checked', 'false')
    expect(settings(userData).spoken).toBe('ru')
  } finally { await b.app.close() }
})

test('an English interface with no language picked: GigaAM is off until it is turned on', async () => {
  const { app, page, userData } = await launch(undefined, 'en-US')
  try {
    await openFromCorner(page, 'settings-open', 'recording')
    const toggle = page.getByTestId('settings-gigaam-toggle')
    await expect(toggle).toHaveAttribute('aria-checked', 'false')
    expect(settings(userData).spoken).toBeUndefined()
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-checked', 'true')
    await expect.poll(() => settings(userData).gigaam).toBe(true)
  } finally { await app.close() }
})

test('another meeting language: GigaAM is off until it is turned on', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'yogurt-gigaam-'))
  writeFileSync(join(userData, 'settings.json'), JSON.stringify({ spoken: 'uk' }))
  const { app, page } = await launch(userData, 'en-US')
  try {
    await openFromCorner(page, 'settings-open', 'recording')
    await expect(page.getByTestId('settings-gigaam-toggle')).toHaveAttribute('aria-checked', 'false')
  } finally { await app.close() }
})

test('the size follows the model that is picked', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'yogurt-gigaam-'))
  writeFileSync(join(userData, 'settings.json'), JSON.stringify({ gigaamModel: 'gigaam-v3-rnnt-punct' }))
  const { app, page } = await launch(userData, 'en-US')
  try {
    await openFromCorner(page, 'settings-open', 'recording')
    await expect(page.getByTestId('settings-gigaam-description')).toContainText('about 232 MB')
  } finally { await app.close() }
})

test('picking Russian for the meetings turns GigaAM on, and another language turns it off again', async () => {
  const { app, page, userData } = await launch(undefined, 'en-US')
  try {
    await openFromCorner(page, 'settings-open', 'recording')
    const toggle = page.getByTestId('settings-gigaam-toggle')
    await expect(toggle).toHaveAttribute('aria-checked', 'false')
    // the spoken language picked above decides it
    await page.getByTestId('settings-spoken').click()
    await page.getByTestId('spoken-multi').click()
    await page.locator('[data-testid="spoken-language"][data-code="ru"]').click()
    await expect(toggle).toHaveAttribute('aria-checked', 'true')
    await expect.poll(() => settings(userData).spoken).toBe('ru')
    // and another language turns it off again
    await page.getByTestId('settings-spoken').click()
    await page.getByTestId('spoken-multi').click()
    await page.locator('[data-testid="spoken-language"][data-code="de"]').click()
    await expect(toggle).toHaveAttribute('aria-checked', 'false')
  } finally { await app.close() }
})
