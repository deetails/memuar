import { expect, it } from 'vitest'
import { PhoneSettings } from '../src/renderer/src/components/PhoneSettings'
import { phonePairing } from '../src/shared/phonePairing'

it('does not render the iPhone pairing block while Memuar has no iPhone app', () => {
  expect(phonePairing).toBe(false)
  expect(PhoneSettings()).toBeNull()
})
