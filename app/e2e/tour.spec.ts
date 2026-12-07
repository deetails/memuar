import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const main = join(import.meta.dirname, '../out/main/index.js')

const launchWith = (userData: string, env: Record<string, string> = {}) =>
  electron.launch({ args: [main], env: { ...process.env, YOGURT_FAKE: '1', YOGURT_USER_DATA: userData, ...env } })
const settingsOf = (dir: string) => JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8'))
const firstRun = { YOGURT_FAKE_PERMISSIONS: 'unknown', YOGURT_FAKE_CALENDAR: 'notDetermined' }

/** A profile that has been through the first run: the permissions are given, the intro is read. */
async function pastFirstRun(dir: string, app: ElectronApplication) {
  const page = await app.firstWindow()
  await page.getByTestId('intro-next').click()
  for (const kind of ['mic', 'systemAudio', 'calendar', 'notifications', 'accessibility']) {
    await page.getByTestId('step-allow').click()
  }
  await expect(page.getByTestId('home')).toBeVisible({ timeout: 15_000 })
  return page
}

test('the tour shows once after the first run, and asks nothing again', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'yogurt-e2e-'))
  const app = await launchWith(dir, firstRun)
  try {
    const page = await pastFirstRun(dir, app)
    // the tour is over the workspace, with its cards
    const tour = page.getByTestId('product-tour')
    await expect(tour).toBeVisible({ timeout: 10_000 })
    await expect(page.getByTestId('tour-skip')).toHaveText('Skip')
    await expect(page.getByTestId('tour-next')).toHaveText('Next')
    // six cards: the last one says Done
    await expect(page.getByTestId('tour-steps').locator('span')).toHaveCount(6)
    for (let i = 0; i < 5; i++) {
      await expect(page.getByTestId('tour-next')).toHaveText('Next')
      await page.getByTestId('tour-next').click()
    }
    await expect(page.getByTestId('tour-next')).toHaveText('Done')
    await page.getByTestId('tour-next').click()
    await expect(tour).toHaveCount(0)
    // the flag is written, the first run is untouched
    expect(settingsOf(dir)).toMatchObject({ tourSeen: true, welcomed: true })
    expect(settingsOf(dir).introSeen).toBe(true)
  } finally { await app.close() }
  // the next launch: no tour of its own
  const again = await launchWith(dir, firstRun)
  try {
    const page = await again.firstWindow()
    await expect(page.getByTestId('home')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByTestId('product-tour')).toHaveCount(0)
  } finally { await again.close() }
})

test('"show the tour again" opens it from the corner menu, without asking the microphone again', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'yogurt-e2e-'))
  const app = await launchWith(dir, firstRun)
  try {
    const page = await pastFirstRun(dir, app)
    await expect(page.getByTestId('product-tour')).toBeVisible({ timeout: 10_000 })
    await page.getByTestId('tour-skip').click()
    await expect(page.getByTestId('product-tour')).toHaveCount(0)
    // the corner menu offers it again
    await page.getByTestId('corner-menu-button').click()
    await page.getByTestId('tour-open').click()
    await expect(page.getByTestId('product-tour')).toBeVisible()
    await expect(page.getByTestId('tour-skip')).toBeVisible()
    // the first run is not asked again: no permission step, the microphone is not requested
    await expect(page.getByTestId('onboarding-step')).toHaveCount(0)
    expect(settingsOf(dir)).toMatchObject({ welcomed: true, introSeen: true })
  } finally { await app.close() }
})
