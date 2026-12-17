import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, test } from 'bun:test'

const appRoot = join(import.meta.dir, '..')
const config = Bun.YAML.parse(readFileSync(join(appRoot, 'electron-builder.yml'), 'utf8'))
const entitlements = readFileSync(join(appRoot, 'build', 'entitlements.mac.plist'), 'utf8')
const inherit = readFileSync(join(appRoot, 'build', 'entitlements.inherit.plist'), 'utf8')

const REQUIRED = [
  'com.apple.security.cs.allow-jit',
  'com.apple.security.cs.allow-unsigned-executable-memory',
  'com.apple.security.cs.disable-library-validation',
  'com.apple.security.cs.allow-dyld-environment-variables',
  'com.apple.security.network.client',
  'com.apple.security.network.server',
]

describe('the release build', () => {
  test('is the app Store-less users install, not the spike', () => {
    expect(config.productName).toBe('Atlas')
    expect(config.appId).toBe('io.byatlas.mac')
  })

  test('signs with the identity from the keychain rather than skipping signing', () => {
    expect(config.mac.identity).toBeUndefined()
    expect(config.mac.hardenedRuntime).toBe(true)
  })

  test('signs the bun runtime the app spawns, without the push entitlement', () => {
    expect(config.mac.binaries).toContain('Contents/Resources/bin/bun')
    expect(config.mac.entitlementsInherit).toBe('build/entitlements.inherit.plist')
    expect(inherit).not.toContain('aps-environment')
  })

  test('ships the native input driver at the root of Resources and signs it', () => {
    expect(config.extraResources).toContainEqual({
      from: 'build/pane-input.node',
      to: 'pane-input.node',
    })
    expect(config.mac.binaries).toContain('Contents/Resources/pane-input.node')
  })

  test('asks for push in the app itself, in production', () => {
    expect(entitlements).toContain('<key>com.apple.developer.aps-environment</key>')
    expect(entitlements).toContain('<string>production</string>')
  })

  test('declares camera and microphone use for sites the operator allows', () => {
    expect(config.mac.extendInfo.NSCameraUsageDescription).toContain('websites')
    expect(config.mac.extendInfo.NSMicrophoneUsageDescription).toContain('websites')
    expect(entitlements).toContain('com.apple.security.device.camera')
    expect(entitlements).toContain('com.apple.security.device.audio-input')
  })

  test('notarizes', () => {
    expect(config.mac.notarize).toBe(true)
  })

  test('names the asset the download button fetches, which is why the version is not in the name', () => {
    expect(config.dmg.artifactName).toBe('macos-arm64-Atlas.dmg')
    expect(config.dmg.title).toBe('Atlas ${version}')
  })

  test('registers the atlas:// scheme that sign-in callbacks return on', () => {
    expect(config.protocols).toEqual([{ name: 'Atlas', schemes: ['atlas'] }])
  })

  test('grants what Chromium and the spawned runtime need', () => {
    for (const key of REQUIRED) expect(entitlements).toContain(`<key>${key}</key>`)
  })
})
