import { describe, expect, it } from 'bun:test'

import type { FileSystemPort } from '@dltech/atlas-core'

import { ShellEnvCell } from '../shell-env'
import { signingRewriterOf } from '../signing-setup'

const KEY = {
  publicKey: 'ssh-ed25519 AAAApublic',
  privateKey: '-----PRIVATE-SECRET-----',
  userName: 'Dennis',
  userEmail: 'dennis@example.com',
}

const scopeOf = (version: string) =>
  expect.stringMatching(new RegExp(`^sync:signing:${version}:[0-9a-f]{8}$`))

const rigOf = (args: { key: typeof KEY | null; failWrites?: boolean }) => {
  const written: string[] = []
  const acked: string[] = []
  const reads = { count: 0 }
  const cell = new ShellEnvCell({ identityOf: async () => ({ name: 'a', email: 'a@b.c' }) })
  const files = {
    mkdir: async () => {},
    writeFile: async (call: { path: string }) => {
      if (args.failWrites === true) throw new Error('disk full')
      written.push(call.path)
    },
  } as unknown as FileSystemPort
  const rewrite = signingRewriterOf({
    reader: {
      read: async () => {
        reads.count += 1
        return args.key
      },
    },
    cell,
    files,
    calls: { ackScope: async ({ scopeKey }) => void acked.push(scopeKey) },
    userId: 'u',
    launchDirectory: '/w/workspace',
  })
  return { rewrite, cell, written, acked, reads }
}

describe('signingRewriterOf', () => {
  it('rewrites the key files and tells the shell env, then acks its scope', async () => {
    const { rewrite, cell, written, acked } = rigOf({ key: KEY })
    await rewrite({ version: '1:5' })
    expect(written).toEqual(['/w/.atlas-agent/signing-key', '/w/.atlas-agent/allowed-signers'])
    expect(cell.hasSigning()).toBe(true)
    expect(acked).toEqual([scopeOf('1:5')])
  })

  it('rewrites again for a new version', async () => {
    const { rewrite, written, acked } = rigOf({ key: KEY })
    await rewrite({ version: '1:5' })
    await rewrite({ version: '1:9' })
    expect(written).toHaveLength(4)
    expect(acked).toEqual([scopeOf('1:5'), scopeOf('1:9')])
  })

  it('writes nothing when the key is gone, and shells start unsigned', async () => {
    const { rewrite, cell, written } = rigOf({ key: null })
    await rewrite({ version: '0:0' })
    expect(written).toEqual([])
    expect(cell.hasSigning()).toBe(true)
  })

  it('fails loudly when a write fails, so the version is not recorded', async () => {
    const { rewrite, acked } = rigOf({ key: KEY, failWrites: true })
    await expect(rewrite({ version: '1:5' })).rejects.toThrow('disk full')
    expect(acked).toEqual([scopeOf('1:5')])
  })
})
