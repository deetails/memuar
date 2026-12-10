import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

it('sets the legacy Keychain name before setting up user data or accessing safeStorage', () => {
  const main = readFileSync(new URL('../src/main/index.ts', import.meta.url), 'utf8')
  const legacyName = main.search(/\bapp\.setName\(['"]Molva['"]\)/)
  const userData = main.search(/\bapp\.setPath\(['"]userData['"],/)
  const safeStorage = main.search(/\bsafeStorage\.\w+\(/)

  expect(legacyName).toBeGreaterThanOrEqual(0)
  expect(userData).toBeGreaterThan(legacyName)
  expect(safeStorage).toBeGreaterThan(userData)
  expect(main.match(/\bapp\.setName\(/g)).toHaveLength(1)
})
