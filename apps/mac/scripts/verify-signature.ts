import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

import { WEBAUTHN_KEYCHAIN_ACCESS_GROUP } from '../webauthn.js'

export function signatureProblems({
  codesign,
  entitlements,
}: {
  codesign: string
  entitlements: string
}): readonly string[] {
  const problems: string[] = []
  if (!/flags=0x[0-9a-f]+\(runtime\)/.test(codesign)) {
    problems.push('the bun runtime is not signed with the hardened runtime')
  }
  if (!/^Authority=Developer ID Application/m.test(codesign)) {
    problems.push('the bun runtime is not Developer ID signed')
  }
  if (!entitlements.includes('com.apple.security.cs.allow-jit')) {
    problems.push('the bun runtime cannot use the JIT')
  }
  return problems
}

export function appEntitlementProblems({
  entitlements,
  keychainAccessGroup = WEBAUTHN_KEYCHAIN_ACCESS_GROUP,
}: {
  entitlements: string
  keychainAccessGroup?: string
}): readonly string[] {
  if (entitlements.includes(keychainAccessGroup)) return []
  return [
    `the app is not entitled to the WebAuthn keychain group ${keychainAccessGroup}, so Touch ID passkeys cannot sign in`,
  ]
}

function display(cmd: readonly string[]): string {
  const result = spawnSync(cmd[0] ?? '', cmd.slice(1), { encoding: 'utf8' })
  if (result.status !== 0) {
    throw new Error(`\`${cmd.join(' ')}\` exited ${result.status ?? 'on a signal'}`)
  }
  return `${result.stdout ?? ''}${result.stderr ?? ''}`
}

if (import.meta.main) {
  const app = process.argv[2]
  if (app === undefined) throw new Error('usage: verify-signature.ts <Atlas.app>')
  const runtime = join(app, 'Contents', 'Resources', 'bin', 'bun')
  const problems = [
    ...signatureProblems({
      codesign: display(['codesign', '-dvv', runtime]),
      entitlements: display(['codesign', '-d', '--entitlements', ':-', runtime]),
    }),
    ...appEntitlementProblems({
      entitlements: display(['codesign', '-d', '--entitlements', ':-', app]),
    }),
  ]
  for (const problem of problems) console.error(`::error::${problem}`)
  if (problems.length > 0) process.exit(1)
  console.log(`${runtime} is Developer ID signed, hardened and JIT-entitled`)
  console.log(`${app} carries the WebAuthn keychain group`)
}
