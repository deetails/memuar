import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { existsSync, mkdtempSync, readFileSync, symlinkSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { settingsSections } from '../src/shared/routes'
import { openFromCorner } from './cornerNavigation'

const main = join(import.meta.dirname, '../out/main/index.js')
// In a packaged app these live beside the app; an unpackaged main looks for them under out/main.
const resourceLink = join(import.meta.dirname, '../out/main/resources')
if (!existsSync(resourceLink)) {
  try { symlinkSync(join(import.meta.dirname, '../resources'), resourceLink, 'dir') } catch {}
}

async function launch() {
  const userData = mkdtempSync(join(tmpdir(), 'yogurt-mask-'))
  const app = await electron.launch({ args: [main], env: { ...process.env, YOGURT_FAKE: '1', YOGURT_USER_DATA: userData, YOGURT_SYSTEM_LANGUAGES: 'ru-RU' } })
  const page = await app.firstWindow()
  await expect(page.getByTestId('home')).toBeVisible()
  return { app, page }
}
const fake = <T>(app: ElectronApplication, fn: string, arg?: unknown): Promise<T> =>
  app.evaluate((_e, [fn, arg]) => (globalThis as unknown as Record<string, Record<string, (a?: unknown) => unknown>>).__fake__[fn as string](arg), [fn, arg] as const) as Promise<T>
/** the note can open a confirm over itself (resume, notice); Escape clears it so the Share button is clickable */
async function clearModals(page: Page) {
  // a fresh profile opens the product tour (a beat after the workspace is ready) and the first-recording notice
  await page.getByTestId('tour-skip').waitFor({ state: 'visible', timeout: 5000 }).catch(() => undefined)
  for (let i = 0; i < 10; i++) {
    if (await page.getByTestId('tour-skip').isVisible().catch(() => false)) await page.getByTestId('tour-skip').click()
    if (await page.getByTestId('recording-notice-cancel').isVisible().catch(() => false)) await page.getByTestId('recording-notice-cancel').click()
    if (await page.locator('.app-modal-backdrop[data-open]').count() === 0) return
    await page.keyboard.press('Escape')
    await page.waitForTimeout(300)
  }
}
/** clicks a Share menu item and answers the one-time outgoing-text confirm if it appears */
async function shareAction(page: Page, item: string) {
  await page.getByTestId('share-button').click()
  await page.getByTestId(item).click()
  const confirm = page.getByTestId('confirm-ok')
  await confirm.waitFor({ state: 'visible', timeout: 2000 }).catch(() => undefined)
  if (await confirm.isVisible().catch(() => false)) await confirm.click()
}
const clip = (app: ElectronApplication) => app.evaluate(async ({ clipboard }) => {
  const item = (await clipboard.read())[0]
  const get = async (type: string) => (item?.types.includes(type) ? (await item.getType(type) as Blob).text() : '')
  return { text: await get('text/plain') }
})
/** turns the mask on through Settings, walking the first-run dialog with its four caveats */
async function enableMask(page: Page) {
  await clearModals(page)
  await openFromCorner(page, 'settings-open', 'mask')
  await expect(page.getByTestId('settings-mask-toggle')).toHaveAttribute('aria-checked', 'false')
  await page.getByTestId('settings-mask-toggle').click()
  const intro = page.getByTestId('mask-intro')
  await expect(intro).toBeVisible()
  await expect(intro.locator('.mask-intro-caveats li')).toHaveCount(4)
  // Escape answers "not yet": the switch stays off
  await page.keyboard.press('Escape')
  await expect(intro).toHaveCount(0)
  await expect(page.getByTestId('settings-mask-toggle')).toHaveAttribute('aria-checked', 'false')
  // a real turn-on goes through the same dialog, then «Понятно» flips the switch
  await page.getByTestId('settings-mask-toggle').click()
  await expect(page.getByTestId('mask-intro')).toBeVisible()
  await page.getByTestId('mask-intro-accept').click()
  await expect(page.getByTestId('settings-mask-toggle')).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByTestId('settings-mask-code-language')).toBeVisible()
}

test('a clean install shows nothing of the mask until it is turned on', async () => {
  const { app, page } = await launch()
  try {
    const id = await fake<string>(app, 'maskMeeting')
    await fake(app, 'go', `/note/${id}`)
    await expect(page.getByTestId('note-enhanced')).toBeVisible()
    await clearModals(page)
    // the Share menu keeps its four ordinary items and nothing of the mask
    await page.getByTestId('share-button').click()
    const menu = page.getByTestId('share-menu')
    await expect(menu).toBeVisible()
    await expect(menu.getByRole('separator')).toHaveCount(1)
    for (const item of ['share-copy-masked', 'share-export-masked', 'share-unmask']) await expect(page.getByTestId(item)).toHaveCount(0)
    // the settings section shows only the master switch while it is off
    await fake(app, 'go', '/settings/mask')
    await expect(page.getByTestId('settings-mask-toggle')).toHaveAttribute('aria-checked', 'false')
    await expect(page.getByTestId('settings-mask-hidden')).toBeVisible()
    await expect(page.getByTestId('settings-mask-code-language')).toHaveCount(0)
    // the sections sit in order, the mask between storage and beta
    const order = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="settings-nav-"]')].map((b) => b.getAttribute('data-testid')?.slice('settings-nav-'.length)))
    expect(order).toEqual(settingsSections)
    expect(settingsSections).toEqual(['general', 'notifications', 'recording', 'summaries', 'connections', 'storage', 'mask', 'beta'])
  } finally { await app.close() }
})

test('turning the mask on shows the four-caveat dialog, then the menu items appear', async () => {
  const { app, page } = await launch()
  try {
    await enableMask(page)
    const id = await fake<string>(app, 'maskMeeting')
    await fake(app, 'go', `/note/${id}`)
    await expect(page.getByTestId('note-enhanced')).toBeVisible()
    await clearModals(page)
    await page.getByTestId('share-button').click()
    const menu = page.getByTestId('share-menu')
    await expect(menu).toBeVisible()
    for (const id of ['share-copy-masked', 'share-export-masked', 'share-unmask']) await expect(page.getByTestId(id)).toBeVisible()
  } finally { await app.close() }
})

test('masked copy is blocked until Nordvik is decided, then the clipboard has codes and no names', async () => {
  const { app, page } = await launch()
  try {
    await enableMask(page)
    const id = await fake<string>(app, 'maskMeeting')
    await fake(app, 'go', `/note/${id}`)
    await expect(page.getByTestId('note-enhanced')).toBeVisible()
    await clearModals(page)
    await shareAction(page, 'share-copy-masked')
    const review = page.getByTestId('mask-review')
    await expect(review).toBeVisible()
    await expect(page.getByTestId('mask-review-action')).toBeDisabled()
    // Nordvik is a doubtful Latin name: hiding it answers the last question
    const finding = page.locator('[data-testid="mask-review-finding"]', { hasText: 'Nordvik' })
    await expect(finding).toBeVisible()
    await finding.getByTestId('mask-finding-hide').click()
    await expect(page.getByTestId('mask-review-action')).toBeEnabled()
    await page.getByTestId('mask-review-action').click()
    await expect(review).toHaveCount(0)
    const text = (await clip(app)).text
    expect(text).not.toContain('Анна Петрова')
    expect(text).not.toContain('anna@example.com')
    expect(text).not.toContain('+7 900')
    expect(text).toContain('150 000 ₽')
    expect(text).toMatch(/\[Человек-\d+\]/)
  } finally { await app.close() }
})

test('restoring names from the clipboard puts Анна Петрова back', async () => {
  const { app, page } = await launch()
  try {
    await enableMask(page)
    const id = await fake<string>(app, 'maskMeeting')
    await fake(app, 'go', `/note/${id}`)
    await expect(page.getByTestId('note-enhanced')).toBeVisible()
    await clearModals(page)
    await shareAction(page, 'share-copy-masked')
    const finding = page.locator('[data-testid="mask-review-finding"]', { hasText: 'Nordvik' })
    await finding.getByTestId('mask-finding-hide').click()
    await page.getByTestId('mask-review-action').click()
    await expect(page.getByTestId('mask-review')).toHaveCount(0)
    // the same Share menu again: restore the copied codes
    await shareAction(page, 'share-unmask')
    const restore = page.getByTestId('mask-restore')
    await expect(restore).toBeVisible()
    await expect(page.getByTestId('mask-restore-result')).toContainText('Анна Петрова')
    await expect(page.getByTestId('mask-restore-status')).toContainText('Восстановлено кодов:')
  } finally { await app.close() }
})

test('masked export writes a file without names, and the review fits 720×520 and 880×600', async () => {
  const exportPath = join(mkdtempSync(join(tmpdir(), 'yogurt-mask-export-')), 'masked.md')
  const app = await electron.launch({ args: [main], env: { ...process.env, YOGURT_FAKE: '1', YOGURT_USER_DATA: mkdtempSync(join(tmpdir(), 'yogurt-mask-')), YOGURT_SYSTEM_LANGUAGES: 'ru-RU', YOGURT_EXPORT_PATH: exportPath } })
  const page = await app.firstWindow()
  try {
    await expect(page.getByTestId('home')).toBeVisible()
    await page.waitForTimeout(500)
    await enableMask(page)
    const id = await fake<string>(app, 'maskMeeting')
    await fake(app, 'go', `/note/${id}`)
    await expect(page.getByTestId('note-enhanced')).toBeVisible()
    await clearModals(page)
    await shareAction(page, 'share-export-masked')
    const review = page.getByTestId('mask-review')
    await expect(review).toBeVisible()
    const finding = page.locator('[data-testid="mask-review-finding"]', { hasText: 'Nordvik' })
    await finding.getByTestId('mask-finding-hide').click()
    await page.getByTestId('mask-review-action').click()
    await expect(review).toHaveCount(0)
    await expect.poll(() => (existsSync(exportPath) ? readFileSync(exportPath, 'utf8') : '')).not.toBe('')
    const markdown = readFileSync(exportPath, 'utf8')
    expect(markdown).not.toContain('Анна Петрова')
    expect(markdown).not.toContain('anna@example.com')
    expect(markdown).not.toContain('+7 900 000-00-00')
  } finally { await app.close(); try { unlinkSync(exportPath) } catch {} }

  // the review modal and the first-run dialog stay on a small window without hiding their buttons
  const app2 = await electron.launch({ args: [main], env: { ...process.env, YOGURT_FAKE: '1', YOGURT_USER_DATA: mkdtempSync(join(tmpdir(), 'yogurt-mask-')), YOGURT_SYSTEM_LANGUAGES: 'ru-RU' } })
  const page2 = await app2.firstWindow()
  try {
    await expect(page2.getByTestId('home')).toBeVisible()
    await page2.waitForTimeout(500)
    for (const [width, height] of [[720, 520], [880, 600]] as const) {
      await app2.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setSize(size[0], size[1]), [width, height])
    }
    await clearModals(page2)
    await openFromCorner(page2, 'settings-open', 'mask')
    await page2.getByTestId('settings-mask-toggle').click()
    await expect(page2.getByTestId('mask-intro')).toBeVisible()
    for (const [width, height] of [[720, 520], [880, 600]] as const) {
      await app2.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setSize(size[0], size[1]), [width, height])
      const viewport = await page2.evaluate(() => window.innerHeight)
      const accept = page2.getByTestId('mask-intro-accept')
      const box = (await accept.boundingBox())!
      expect(box.y + box.height).toBeLessThanOrEqual(viewport)
      await page2.screenshot({ path: join('app', 'test-results', `mask-intro-${width}x${height}.png`), animations: 'disabled' })
    }
    await page2.getByTestId('mask-intro-accept').click()
    const id = await fake<string>(app2, 'maskMeeting')
    await fake(app2, 'go', `/note/${id}`)
    await expect(page2.getByTestId('note-enhanced')).toBeVisible()
    await clearModals(page2)
    await shareAction(page2, 'share-copy-masked')
    await expect(page2.getByTestId('mask-review')).toBeVisible()
    for (const [width, height] of [[720, 520], [880, 600]] as const) {
      await app2.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setSize(size[0], size[1]), [width, height])
      const viewport = await page2.evaluate(() => window.innerHeight)
      const action = page2.getByTestId('mask-review-action')
      const box = (await action.boundingBox())!
      expect(box.y + box.height).toBeLessThanOrEqual(viewport)
      await page2.screenshot({ path: join('app', 'test-results', `mask-review-${width}x${height}.png`), animations: 'disabled' })
    }
  } finally { await app2.close() }
})