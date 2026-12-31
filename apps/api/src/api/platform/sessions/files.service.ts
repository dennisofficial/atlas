import { randomUUID } from 'node:crypto'
import { basename } from 'node:path'
import {
  BadRequestException,
  Inject,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common'
import { ControlPlane, type WorktreeChangesRead } from '@dltech/atlas-control'
import {
  contextMediaKindOf,
  contextMimeOf,
  SINGLE_PUT_BYTES,
  uploadBlobPathnameOf,
} from '@dltech/atlas-core'
import { MediaStore } from '@dltech/atlas-media'
import {
  ECallFailure,
  ECallStatus,
  EFilesRoot,
  FILES_SEARCH_LIMIT,
  type CallOp,
  type CallResult,
  type FilesDownloadOutput,
  type FilesReadOutput,
  type FilesSearchOutput,
  type FilesTreeOutput,
} from '@dltech/atlas-protocol'
import { safeUploadName } from '@dltech/atlas-wire'
import { contextDirOf, POD_OPS, type PodOps } from '../../../agent'
import { refusalOf } from './file-refusal'
import { changedPathsIn, checkoutIn, latestPerWorktree, resolveInside } from './files-checkout'
import {
  podFailureError,
  PodNotReadyError,
  reachablePodOutcome,
  type FailedResult,
} from './pod-errors'
import { SessionsService } from './sessions.service'

const filesFailureError = (result: FailedResult) =>
  result.error.code === ECallFailure.NotFound ? new PodNotReadyError() : podFailureError(result)

const DOWNLOAD_TTL_MS = 15 * 60 * 1000
const NUL = '\u0000'

const HIDDEN_NAMES: ReadonlySet<string> = new Set(['.git', 'node_modules'])

type Success = Extract<CallResult, { status: ECallStatus.Ok }>
type DirectoryResult = Extract<Success, { op: 'readDirectory' }>
type StatResult = Extract<Success, { op: 'stat' }>
type ReadFileResult = Extract<Success, { op: 'readFile' }>
type ReadBytesResult = Extract<Success, { op: 'readBytes' }>
type SearchFilesResult = Extract<Success, { op: 'searchFiles' }>
type PutFileResult = Extract<Success, { op: 'putFile' }>

type FileAddress = {
  userId: string
  sessionId: string
  path: string
  checkoutId?: string | undefined
  root?: EFilesRoot | undefined
}

const pathWithin = (args: { directory: string; name: string }): string =>
  args.directory === '' ? args.name : `${args.directory}/${args.name}`

@Injectable()
export class FilesService {
  constructor(
    @Inject(ControlPlane) private readonly plane: ControlPlane,
    @Inject(SessionsService) private readonly sessions: SessionsService,
    @Inject(MediaStore) private readonly store: MediaStore,
    @Optional() @Inject(POD_OPS) private readonly ops: PodOps | null = null,
  ) {}

  private async invoke(args: {
    sessionId: string
    op: Parameters<PodOps['invoke']>[0]['op']
  }): Promise<CallResult> {
    if (this.ops === null) throw new ServiceUnavailableException('pod access is not running')
    return reachablePodOutcome(await this.ops.invoke({ ...args, waitForHolder: true })).result
  }

  private async changes(args: {
    sessionId: string
    checkoutId: string | undefined
  }): Promise<{ checkout: WorktreeChangesRead | undefined; changed: ReadonlySet<string> }> {
    const checkouts = await this.plane.readChanges({ sessionId: args.sessionId })
    if (args.checkoutId === undefined)
      return { checkout: undefined, changed: changedPathsIn(latestPerWorktree(checkouts)[0]) }
    const checkout = checkoutIn({ checkouts, checkoutId: args.checkoutId })
    return { checkout, changed: changedPathsIn(checkout) }
  }

  private async checkoutOf(args: {
    sessionId: string
    checkoutId: string | undefined
  }): Promise<WorktreeChangesRead | undefined> {
    const checkouts = await this.plane.readChanges({ sessionId: args.sessionId })
    if (args.checkoutId === undefined) return latestPerWorktree(checkouts)[0]
    return checkoutIn({ checkouts, checkoutId: args.checkoutId })
  }

  private async scopeOf(args: {
    sessionId: string
    checkoutId: string | undefined
    root: EFilesRoot | undefined
  }): Promise<{ base: string | undefined; changed: ReadonlySet<string> }> {
    if (args.root === EFilesRoot.Context)
      return { base: contextDirOf(), changed: new Set<string>() }
    const { checkout, changed } = await this.changes({
      sessionId: args.sessionId,
      checkoutId: args.checkoutId,
    })
    return { base: checkout?.worktreePath, changed }
  }

  async tree(args: {
    userId: string
    sessionId: string
    directory: string
    checkoutId?: string | undefined
    root?: EFilesRoot | undefined
  }): Promise<FilesTreeOutput> {
    await this.sessions.requireOwnedSession({ userId: args.userId, sessionId: args.sessionId })
    const { base, changed } = await this.scopeOf({
      sessionId: args.sessionId,
      checkoutId: args.checkoutId,
      root: args.root,
    })
    const relative = args.directory === '' ? '.' : args.directory
    const result = await this.invoke({
      sessionId: args.sessionId,
      op: {
        op: 'readDirectory',
        path: base === undefined ? relative : resolveInside({ root: base, path: args.directory }),
      },
    })
    if (result.status === ECallStatus.Failed) throw filesFailureError(result)
    const listing = result as DirectoryResult
    const entries = listing.value
      .filter((entry) => !HIDDEN_NAMES.has(entry.name))
      .map((entry) => ({
        name: entry.name,
        isDirectory: entry.isDirectory,
        changed: changed.has(pathWithin({ directory: args.directory, name: entry.name })),
      }))
      .sort((left, right) =>
        left.isDirectory === right.isDirectory
          ? left.name.localeCompare(right.name)
          : left.isDirectory
            ? -1
            : 1,
      )
    return { directory: args.directory, entries }
  }

  async search(args: {
    userId: string
    sessionId: string
    query: string
    checkoutId?: string | undefined
  }): Promise<FilesSearchOutput> {
    await this.sessions.requireOwnedSession({ userId: args.userId, sessionId: args.sessionId })
    const checkout = await this.checkoutOf({
      sessionId: args.sessionId,
      checkoutId: args.checkoutId,
    })
    const result = await this.invoke({
      sessionId: args.sessionId,
      op: {
        op: 'searchFiles',
        cwd: checkout?.worktreePath ?? '.',
        query: args.query,
        limit: FILES_SEARCH_LIMIT,
      },
    })
    if (result.status === ECallStatus.Failed) throw filesFailureError(result)
    return (result as SearchFilesResult).value
  }

  private async targetOf(args: FileAddress): Promise<string> {
    await this.sessions.requireOwnedSession({ userId: args.userId, sessionId: args.sessionId })
    const { base } = await this.scopeOf({
      sessionId: args.sessionId,
      checkoutId: args.checkoutId,
      root: args.root,
    })
    return base === undefined ? args.path : resolveInside({ root: base, path: args.path })
  }

  async download(args: FileAddress): Promise<FilesDownloadOutput> {
    const target = await this.targetOf(args)
    const stat = await this.invoke({
      sessionId: args.sessionId,
      op: { op: 'stat', path: target },
    })
    if (stat.status === ECallStatus.Failed) throw podFailureError(stat)
    const { isFile, size } = (stat as StatResult).value
    if (!isFile) throw new BadRequestException('not a file')
    if (size > SINGLE_PUT_BYTES)
      throw new BadRequestException('this file is over the 100 MB download limit')
    const name = safeUploadName(basename(args.path))
    const pathname = uploadBlobPathnameOf({ userId: args.userId, uploadId: randomUUID(), name })
    const validUntil = Date.now() + DOWNLOAD_TTL_MS
    const url = await this.store.presignPut({
      pathname,
      maximumSizeInBytes: SINGLE_PUT_BYTES,
      validUntil,
    })
    const uploaded = await this.uploadedSizeOf({
      sessionId: args.sessionId,
      pathname,
      op: { op: 'putFile', path: target, url, size },
    })
    const delegation = await this.store.issueReadDelegation({ validUntil })
    const downloadUrl = await this.store.presignGet({
      delegation,
      pathname,
      validUntil,
      download: true,
    })
    return { name, size: uploaded, downloadUrl }
  }

  private async uploadedSizeOf(args: {
    sessionId: string
    pathname: string
    op: Extract<CallOp, { op: 'putFile' }>
  }): Promise<number> {
    try {
      const put = await this.invoke({ sessionId: args.sessionId, op: args.op })
      if (put.status === ECallStatus.Failed) throw podFailureError(put)
      return (put as PutFileResult).value.size
    } catch (failure) {
      const stored = await this.store.head({ pathname: args.pathname }).catch(() => null)
      if (stored === null) throw failure
      return stored.size
    }
  }

  async read(args: FileAddress): Promise<FilesReadOutput> {
    const target = await this.targetOf(args)
    const stat = await this.invoke({
      sessionId: args.sessionId,
      op: { op: 'stat', path: target },
    })
    if (stat.status === ECallStatus.Failed)
      return { file: { type: 'refused', path: args.path, reason: stat.error.message } }
    const stats = stat as StatResult
    const refusal = refusalOf({ path: args.path, stat: stats.value })
    if (refusal !== undefined) return { file: refusal }
    const media = contextMediaKindOf(args.path)
    if (media !== null) {
      const bytes = await this.invoke({
        sessionId: args.sessionId,
        op: { op: 'readBytes', path: target },
      })
      if (bytes.status === ECallStatus.Failed)
        return { file: { type: 'refused', path: args.path, reason: bytes.error.message } }
      return {
        file: {
          type: 'media',
          path: args.path,
          kind: media,
          mime: contextMimeOf(args.path),
          base64: (bytes as ReadBytesResult).value,
          bytes: stats.value.size,
        },
      }
    }
    const read = await this.invoke({
      sessionId: args.sessionId,
      op: { op: 'readFile', path: target },
    })
    if (read.status === ECallStatus.Failed)
      return { file: { type: 'refused', path: args.path, reason: read.error.message } }
    const file = read as ReadFileResult
    if (file.value.includes(NUL))
      return { file: { type: 'refused', path: args.path, reason: 'no preview for this file' } }
    return {
      file: {
        type: 'text',
        path: args.path,
        content: file.value,
        truncated: false,
        bytes: stats.value.size,
      },
    }
  }
}
