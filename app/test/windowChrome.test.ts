import { expect, it } from 'vitest'
import { titleBarOverlay, windowChrome } from '../src/main/windowChrome'

it('a Mac keeps its inset traffic lights and native glass, exactly as before', () => {
  expect(windowChrome('darwin', false)).toEqual({ titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 20 }, backgroundColor: '#F6F4EF', vibrancy: 'under-window', visualEffectState: 'active' })
  expect(windowChrome('darwin', true)).toMatchObject({ backgroundColor: '#1C1B19' })
})

it('Windows and Linux: no title or menu bar; the system draws its window buttons over the top right, in the sidebar colours', () => {
  for (const os of ['win32', 'linux']) {
    expect(windowChrome(os, false)).toEqual({ titleBarStyle: 'hidden', titleBarOverlay: { color: '#F3F1EB', symbolColor: '#2B2A28', height: 52 }, autoHideMenuBar: true, backgroundColor: '#F3F1EB' })
    expect(windowChrome(os, true)).toEqual({ titleBarStyle: 'hidden', titleBarOverlay: { color: '#26241F', symbolColor: '#EDEAE3', height: 52 }, autoHideMenuBar: true, backgroundColor: '#26241F' })
  }
  expect(titleBarOverlay(true)).toEqual({ color: '#26241F', symbolColor: '#EDEAE3', height: 52 })
})
