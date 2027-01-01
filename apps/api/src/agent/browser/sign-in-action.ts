import { randomUUID } from 'node:crypto'
import { dirname, isAbsolute, resolve } from 'node:path'

import type { AgentFileSystemPort, ThreadId, ToolOutcome } from '@dltech/atlas-core'
import {
  EBrowserAction,
  SIGN_IN_FILE_MAX_BYTES,
  isHostInSites,
  signInFileSchema,
  type BrowserActivity,
  type BrowserInput,
  type SignInFile,
} from '@dltech/atlas-protocol/mac-link'

import { explainedReasonOf, failureOf, quotedFailureOf } from './browser-outcome'
import type { BrowserActor } from './browser-port'

const SIGN_IN_ACTIONS: ReadonlySet<EBrowserAction> = new Set([
  EBrowserAction.CopySignIns,
  EBrowserAction.ApplySignIns,
])

const SECRET_FILE_MODE = 0o600

const SECRET_NOTE = 'The file holds secrets: never read or print it.'

export const isSignInAction = (action: EBrowserAction): boolean => SIGN_IN_ACTIONS.has(action)

export type SignInRun = {
  actor: BrowserActor
  files: AgentFileSystemPort
  input: BrowserInput
  signal: AbortSignal
  callId: string
  projectDirectory: string
  threadId: ThreadId
  onStarted: (activity: BrowserActivity) => void
}

type Counts = readonly { site: string; cookies: number }[]

const countsOf = (signIns: SignInFile): Counts =>
  signIns.sites.map((site) => ({
    site,
    cookies: signIns.cookies.filter((cookie) =>
      isHostInSites({ host: cookie.domain, sites: [site] }),
    ).length,
  }))

const listedOf = (counts: Counts): string =>
  counts.map((count) => `${count.site} (${count.cookies})`).join(', ')

const totalOf = (signIns: SignInFile): string =>
  signIns.cookies.length === 1 ? '1 sign-in cookie' : `${signIns.cookies.length} sign-in cookies`

const askMac = (run: SignInRun, signIns?: SignInFile) =>
  run.actor.run({
    input: run.input,
    signal: run.signal,
    callId: run.callId,
    onStarted: run.onStarted,
    ...(signIns === undefined ? {} : { signIns }),
  })

const emptyNoteOf = (counts: Counts): string => {
  const empty = counts.filter((count) => count.cookies === 0).map((count) => count.site)
  if (empty.length === 0) return ''
  return ` The Mac holds no cookies for ${empty.join(', ')}, so applying this file signs the Mac out there.`
}

const succeeded = (args: {
  action: EBrowserAction
  message: string
  signIns: SignInFile
  path: string
}): ToolOutcome => ({
  ok: true,
  output: {
    ok: true,
    message: args.message,
    sites: args.signIns.sites,
    counts: countsOf(args.signIns),
    path: args.path,
  },
  modelText: args.message,
  spanDetail: { 'browser.action': args.action },
})

const storeSignIns = async (args: {
  files: AgentFileSystemPort
  path: string
  signIns: SignInFile
  threadId: ThreadId
}): Promise<boolean> => {
  const { files, path, threadId } = args
  const temporary = `${path}.${randomUUID()}.tmp`
  try {
    await files.mkdir({ path: dirname(path), threadId })
    await files.writeFile({
      path: temporary,
      content: JSON.stringify(args.signIns),
      mode: SECRET_FILE_MODE,
      threadId,
    })
    await files.rename({ from: temporary, to: path, threadId })
    return true
  } catch {
    await files.removeFile({ path: temporary, threadId }).catch(() => undefined)
    return false
  }
}

const loadSignIns = async (args: {
  files: AgentFileSystemPort
  path: string
  threadId: ThreadId
}): Promise<{ signIns: SignInFile } | { problem: string }> => {
  const { files, path, threadId } = args
  const stats = await files.stat({ path, threadId }).catch(() => null)
  if (stats === null || !stats.isFile()) return { problem: `${path} is not a file.` }
  const tooLarge = { problem: `${path} is too large to be a sign-in file.` }
  if (stats.size > SIGN_IN_FILE_MAX_BYTES) return tooLarge
  const bytes = await files.readBytes({ path, threadId }).catch(() => null)
  if (bytes === null) return { problem: `${path} could not be read.` }
  if (bytes.byteLength > SIGN_IN_FILE_MAX_BYTES) return tooLarge
  const notSignIns = { problem: `${path} is not a sign-in file that copySignIns wrote.` }
  let parsed: unknown
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    return notSignIns
  }
  const signIns = signInFileSchema.safeParse(parsed)
  return signIns.success ? { signIns: signIns.data } : notSignIns
}

const runCopy = async (run: SignInRun & { path: string }): Promise<ToolOutcome> => {
  const { action } = run.input
  const result = await askMac(run)
  if (!result.ok) return quotedFailureOf({ reason: explainedReasonOf(result.message), action })
  const { signIns } = result
  if (signIns === undefined)
    return failureOf({
      reason: 'The Mac app sent no sign-ins. Ask the operator to update the Mac app.',
      action,
    })
  const stored = await storeSignIns({
    files: run.files,
    path: run.path,
    signIns,
    threadId: run.threadId,
  })
  if (!stored)
    return failureOf({ reason: `Could not write the sign-in file at ${run.path}.`, action })
  const counts = countsOf(signIns)
  return succeeded({
    action,
    signIns,
    path: run.path,
    message: `Copied ${totalOf(signIns)} for ${listedOf(counts)} to ${run.path}.${emptyNoteOf(counts)} ${SECRET_NOTE}`,
  })
}

const runApply = async (run: SignInRun & { path: string }): Promise<ToolOutcome> => {
  const { action } = run.input
  const loaded = await loadSignIns({ files: run.files, path: run.path, threadId: run.threadId })
  if ('problem' in loaded) return failureOf({ reason: loaded.problem, action })
  const { signIns } = loaded
  const result = await askMac(run, signIns)
  if (!result.ok) return quotedFailureOf({ reason: explainedReasonOf(result.message), action })
  return succeeded({
    action,
    signIns,
    path: run.path,
    message: `Applied ${totalOf(signIns)} for ${listedOf(countsOf(signIns))} on the Mac from ${run.path}.`,
  })
}

export const runSignInAction = async (run: SignInRun): Promise<ToolOutcome> => {
  const { input, projectDirectory } = run
  if (input.path === undefined)
    return failureOf({ reason: 'Supply the path of the sign-in file.', action: input.action })
  const path = isAbsolute(input.path) ? input.path : resolve(projectDirectory, input.path)
  if (input.action === EBrowserAction.CopySignIns) return await runCopy({ ...run, path })
  return await runApply({ ...run, path })
}
