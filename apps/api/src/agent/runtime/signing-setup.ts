import { join } from 'node:path'

import type { FileSystemPort } from '@dltech/atlas-core'
import { runInCallScope, type RemoteCalls } from '@dltech/atlas-host'
import type { LogPort } from '@dltech/atlas-observability'

import type { SigningKey, SigningKeyReader } from '../tokens/signing-key-reader'
import { abortable } from './abortable'
import type { ShellEnvCell, SigningConfig } from './shell-env'
import { syncScopeKeyOf } from './sync-scope'
import { ALLOWED_SIGNERS_FILE, SIGNING_KEY_FILE, exists, stateDirOf } from './workspace-state'

const SIGNING_SCOPE = 'setup:signing'

const withTrailingNewline = (text: string): string => (text.endsWith('\n') ? text : `${text}\n`)

const signingPathsOf = (stateDir: string): { keyPath: string; allowedSignersPath: string } => ({
  keyPath: join(stateDir, SIGNING_KEY_FILE),
  allowedSignersPath: join(stateDir, ALLOWED_SIGNERS_FILE),
})

const writeSigningFiles = async (args: {
  files: FileSystemPort
  stateDir: string
  key: SigningKey
}): Promise<SigningConfig> => {
  const { files, stateDir, key } = args
  const { keyPath, allowedSignersPath } = signingPathsOf(stateDir)
  await files.mkdir({ path: stateDir })
  await files.writeFile({
    path: keyPath,
    content: withTrailingNewline(key.privateKey),
    mode: 0o600,
  })
  await files.writeFile({
    path: allowedSignersPath,
    content: `${key.userEmail} ${key.publicKey.trim()}\n`,
    mode: 0o644,
  })
  return { keyPath, allowedSignersPath, userName: key.userName, userEmail: key.userEmail }
}

export const prepareSigning = async (args: {
  reader: Pick<SigningKeyReader, 'read'> | undefined
  files: FileSystemPort
  calls: Pick<RemoteCalls, 'ackScope'>
  userId: string
  launchDirectory: string
  signal: AbortSignal
  log?: LogPort | undefined
}): Promise<SigningConfig | null> => {
  if (args.reader === undefined) return null
  let wrote = false
  try {
    const key = await abortable(args.reader.read({ userId: args.userId }), args.signal)
    if (key === null) return null
    wrote = true
    return await runInCallScope({
      scopeKey: SIGNING_SCOPE,
      body: () =>
        writeSigningFiles({ files: args.files, stateDir: stateDirOf(args.launchDirectory), key }),
    })
  } catch (error) {
    if (args.signal.aborted) throw error
    args.log?.warn({
      source: 'runtime.signing-key',
      message: 'signing key unavailable; commits in this session start unsigned',
      error: error instanceof Error ? error.message : 'unknown error',
    })
    return null
  } finally {
    if (wrote) await args.calls.ackScope({ scopeKey: SIGNING_SCOPE }).catch(() => undefined)
  }
}

export const signingRewriterOf = (args: {
  reader: Pick<SigningKeyReader, 'read'> | undefined
  cell: ShellEnvCell
  files: FileSystemPort
  calls: Pick<RemoteCalls, 'ackScope'>
  userId: string
  launchDirectory: string
}): ((args: { version: string }) => Promise<void>) => {
  return async ({ version }) => {
    const key = args.reader === undefined ? null : await args.reader.read({ userId: args.userId })
    if (key === null) {
      args.cell.setSigning(null)
      return
    }
    const scopeKey = syncScopeKeyOf(`signing:${version}`)
    try {
      const written = await runInCallScope({
        scopeKey,
        body: () =>
          writeSigningFiles({ files: args.files, stateDir: stateDirOf(args.launchDirectory), key }),
      })
      args.cell.setSigning(written)
    } finally {
      await args.calls.ackScope({ scopeKey }).catch(() => undefined)
    }
  }
}

export const signingRefresher = (args: {
  reader: Pick<SigningKeyReader, 'read'> | undefined
  cell: ShellEnvCell
  files: FileSystemPort
  calls: Pick<RemoteCalls, 'ackScope'>
  userId: string
  launchDirectory: string
  log?: LogPort | undefined
}): (() => Promise<void>) => {
  let running: Promise<void> | undefined
  const refresh = async (): Promise<void> => {
    const key = args.reader === undefined ? null : await args.reader.read({ userId: args.userId })
    if (key === null) {
      args.cell.setSigning(null)
      return
    }
    const paths = signingPathsOf(stateDirOf(args.launchDirectory))
    if (await exists({ files: args.files, path: paths.keyPath })) {
      args.cell.setSigning({
        ...paths,
        userName: key.userName,
        userEmail: key.userEmail,
      })
      return
    }
    const written = await prepareSigning({
      reader: args.reader,
      files: args.files,
      calls: args.calls,
      userId: args.userId,
      launchDirectory: args.launchDirectory,
      signal: new AbortController().signal,
      log: args.log,
    })
    args.cell.setSigning(written)
  }
  return async () => {
    if (args.cell.hasSigning()) return
    running ??= refresh().finally(() => {
      running = undefined
    })
    try {
      await running
    } catch (error) {
      args.log?.warn({
        source: 'runtime.signing-key',
        message: 'signing key unavailable; commits in this shell start unsigned',
        error: error instanceof Error ? error.message : 'unknown error',
      })
    }
  }
}
