import { describe, expect, it } from 'bun:test'

import { ShellEnvCell, type GitIdentity, type SigningConfig } from '../shell-env'

const signal = new AbortController().signal

const identity: GitIdentity = { name: 'octocat', email: '583231+octocat@users.noreply.github.com' }

const signing: SigningConfig = {
  keyPath: '/atlas/workspaces/.atlas-agent/signing-key',
  allowedSignersPath: '/atlas/workspaces/.atlas-agent/allowed-signers',
  userName: 'Dennis Signer',
  userEmail: 'dennis@example.com',
}

const gitConfigOf = (env: Readonly<Record<string, string>>): [string, string][] => {
  const count = Number(env.GIT_CONFIG_COUNT ?? '0')
  return Array.from({ length: count }, (_, index): [string, string] => [
    env[`GIT_CONFIG_KEY_${index}`] ?? '',
    env[`GIT_CONFIG_VALUE_${index}`] ?? '',
  ])
}

describe('ShellEnvCell signing', () => {
  it('takes a signing config set after the token, without asking for the identity again', async () => {
    const asked: string[] = []
    const cell = new ShellEnvCell({
      identityOf: async ({ token }) => {
        asked.push(token)
        return identity
      },
    })
    expect(cell.hasSigning()).toBe(false)
    await cell.updateToken({ token: 'gho_one', launchDirectory: '/w', signal })
    cell.setSigning(signing)
    expect(cell.hasSigning()).toBe(true)
    await cell.updateToken({ token: 'gho_one', launchDirectory: '/w', signal })
    expect(gitConfigOf(cell.current())).toContainEqual(['user.signingkey', signing.keyPath])
    expect(cell.current().GH_TOKEN).toBe('gho_one')
    expect(asked).toEqual(['gho_one'])
  })

  it('knows its signing once a refresh set it, even when there is no key', async () => {
    const cell = new ShellEnvCell({ identityOf: async () => identity })
    await cell.refresh({ token: null, signing: null, launchDirectory: '/w', signal })
    expect(cell.hasSigning()).toBe(true)
  })
})
