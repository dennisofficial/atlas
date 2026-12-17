import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, test } from 'bun:test'

import { WEBAUTHN_KEYCHAIN_ACCESS_GROUP } from '../../webauthn.js'
import { appEntitlementProblems } from '../verify-signature'

const signed = readFileSync(
  join(import.meta.dir, '..', '..', 'build', 'entitlements.mac.plist'),
  'utf8',
)

describe('the app entitlements the release ships', () => {
  test('name the keychain group the Touch ID credentials are stored under', () => {
    expect(appEntitlementProblems({ entitlements: signed })).toEqual([])
  })

  test('fail the release when signing dropped the group, which would leave passkeys broken', () => {
    const withoutGroup = signed.replace(
      /<key>keychain-access-groups<\/key>\s*<array>[\s\S]*?<\/array>/,
      '',
    )
    expect(appEntitlementProblems({ entitlements: withoutGroup })).toEqual([
      `the app is not entitled to the WebAuthn keychain group ${WEBAUTHN_KEYCHAIN_ACCESS_GROUP}, so Touch ID passkeys cannot sign in`,
    ])
  })
})
