import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

// Windows checks the file out with CRLF line endings
const config = readFileSync(join(__dirname, '../electron-builder.yml'), 'utf8').replaceAll('\r\n', '\n')

it('packages the legal documents and complete license notices', () => {
  const resources = join(__dirname, '../resources')
  for (const [dir, files] of Object.entries({
    licenses: ['yogurt-MIT.txt', 'LICENSE-Molva.txt', 'THIRD_PARTY_NOTICES.md', 'NOTICE-Gemma.txt', 'gemma-terms-of-use.txt', 'gemma-prohibited-use-policy.txt', 'gemma-4-Apache-2.0.txt'],
    legal: ['privacy.ru.md', 'privacy.en.md', 'terms.ru.md', 'terms.en.md'],
  })) {
    expect(config).toContain(`- from: resources/${dir}\n    to: ${dir}`)
    for (const file of files) expect(readFileSync(join(resources, dir, file), 'utf8').trim()).not.toBe('')
  }
  for (const [bundled, root] of [['LICENSE-Molva.txt', 'LICENSE'], ['THIRD_PARTY_NOTICES.md', 'THIRD_PARTY_NOTICES.md']]) {
    expect(readFileSync(join(resources, 'licenses', bundled), 'utf8')).toBe(readFileSync(join(__dirname, '../..', root), 'utf8'))
  }
})

it('declares the companion Bonjour service alongside its Local Network explanation', () => {
  expect(config).toContain('NSLocalNetworkUsageDescription:')
  expect(config).toMatch(/NSBonjourServices:\n      - _yogurt\._tcp\n/)
})

it('uninstalling on Windows never deletes the profile: it holds every meeting', () => {
  expect(config).toMatch(/^nsis:\n(?:  .*\n)*  deleteAppDataOnUninstall: false$/m)
  expect(config).not.toMatch(/deleteAppDataOnUninstall: true/)
})

it('Windows and Linux builds have fixed file names, like the Mac one', () => {
  expect(config).toContain('productName: Memuar')
  expect(config).toContain('artifactName: Memuar-mac-${arch}.${ext}')
  expect(config).toContain('artifactName: Memuar-windows-${arch}.${ext}')
  expect(config).toContain('artifactName: Memuar-linux-${arch}.${ext}')
})

it('ships the compact and titled Mac tray templates at both display scales', () => {
  for (const scale of [1, 2]) {
    for (const [name, width] of [['tray', 22], ['tray-titled', 23]] as const) {
      const file = name + (scale === 2 ? '@2x' : '') + '.png'
      expect(config).toContain('"' + file + '"')
      const png = readFileSync(join(__dirname, '../resources', file))
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([width * scale, 22 * scale])
    }
  }
})

it("only Windows and Linux carry the colour tray icons (the Mac's package keeps its own files)", () => {
  const block = (name: string) => config.match(new RegExp(`^${name}:\\n((?:  .*\\n|\\n)*)`, 'm'))?.[1] ?? ''
  for (const os of ['win', 'linux']) expect(block(os)).toContain('filter: ["tray-color*.png", "tray-recording*.png"]')
  expect(config.split(/^win:$/m)[0]).not.toContain('tray-color')
  for (const state of ['color', 'recording']) for (const theme of ['', '-dark']) for (const [scale, size] of [['', 16], ['@2x', 32]] as const) {
    const png = readFileSync(join(__dirname, '../resources', `tray-${state}${theme}${scale}.png`))
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([size, size])
  }
})

it("every system carries the speed check's clip: Windows and Linux time their speech models on it, and a Mac tries Parakeet on it before using it", () => {
  // in the list every system's package gets (a system's own extra resources are added to it)
  expect(config.split(/^electronFuses:$/m)[0]).toContain('{ from: resources/speed, to: speed }')
})

it('platform packaging runs before signing through the shared afterPack hook', () => {
  expect(config).toMatch(/^afterPack: scripts\/after-pack\.cjs$/m)
})

it("sherpa-onnx's addon and libraries (telling speakers apart) are kept outside app.asar on every system, each with only its own build", () => {
  const unpack = config.match(/^asarUnpack:\n((?:  .*\n)*)/m)?.[1] ?? ''
  expect(unpack).toContain('"**/node_modules/sherpa-onnx-node/**"')
  expect(unpack).toContain('"**/node_modules/sherpa-onnx-*/**"')
  const block = (name: string) => config.match(new RegExp(`^${name}:\\n((?:  .*\\n|\\n)*)`, 'm'))?.[1] ?? ''
  const dropped = (os: string) => block(os).match(/"!\*\*\/node_modules\/sherpa-onnx-\{([^}]+)\}\*\/\*\*"/)?.[1].split(',') ?? []
  const keeps = { mac: 'darwin-arm64', win: 'win-x64', linux: 'linux-x64' }
  for (const [os, own] of Object.entries(keeps)) {
    expect(dropped(os).length).toBeGreaterThan(0)
    // nothing dropped is a prefix of the build this system needs, and the loader package itself (sherpa-onnx-node) stays
    for (const d of dropped(os)) { expect(own.startsWith(d)).toBe(false); expect('node'.startsWith(d)).toBe(false) }
  }
  // a Windows release signs the addon and its DLLs (Code Integrity blocks unsigned ones, #99)
  expect(block('win')).toContain('signExts: [".dll", ".node"]')
})
