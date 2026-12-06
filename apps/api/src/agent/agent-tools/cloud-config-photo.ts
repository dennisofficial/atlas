import { isAbsolute, resolve } from 'node:path'

import {
  type AgentFileSystemPort,
  MAX_INLINE_BYTES,
  type ThreadId,
  type ToolOutcome,
} from '@dltech/atlas-core'
import { EAccessScope } from '@dltech/atlas-wire/web'

import type { ProjectPhotoPort } from '../project-photos/project-photo-port'
import { ECloudConfigAction } from './cloud-config-kinds'
import { done, fail } from './cloud-outcome'

export type ProjectPhotoAccess = {
  photos: ProjectPhotoPort
  files: AgentFileSystemPort
  projectId: string
  userId: string
}

export const PHOTO_SCOPE_REASON =
  'photo applies to the project of this session; scope must be project'

const MEBIBYTE = 1024 * 1024

const photoState = (photoUrl: string | null): ToolOutcome =>
  photoUrl === null
    ? done({ text: 'This project has no photo.', output: { photoUrl: null } })
    : done({ text: `Project photo: ${photoUrl}`, output: { photoUrl } })

const bytesAt = async (args: {
  files: AgentFileSystemPort
  path: string
  threadId: ThreadId
}): Promise<Uint8Array | ToolOutcome> => {
  const stats = await args.files.stat({ path: args.path, threadId: args.threadId })
  if (!stats.isFile()) return fail(`${args.path} is not a file`)
  if (stats.size > MAX_INLINE_BYTES) {
    return fail(`${args.path} is larger than ${MAX_INLINE_BYTES / MEBIBYTE} MiB`)
  }
  const bytes = await args.files.readBytes({ path: args.path, threadId: args.threadId })
  if (bytes.byteLength > MAX_INLINE_BYTES) {
    return fail(`${args.path} is larger than ${MAX_INLINE_BYTES / MEBIBYTE} MiB`)
  }
  return bytes
}

export const projectPhoto = async (args: {
  access: ProjectPhotoAccess | undefined
  scope: EAccessScope
  action: ECloudConfigAction
  path: string | undefined
  projectDirectory: string
  threadId: ThreadId
}): Promise<ToolOutcome> => {
  const { access } = args
  if (args.scope !== EAccessScope.Project || access === undefined) return fail(PHOTO_SCOPE_REASON)
  const project = await access.photos.projectOf(access.projectId)
  if (project === null) return fail('the project of this session no longer exists')
  if (project.ownerUserId !== access.userId) {
    return fail('only the owner of this project can change its photo')
  }
  if (args.action === ECloudConfigAction.List || args.action === ECloudConfigAction.Read) {
    return photoState(project.photoUrl)
  }
  if (args.action === ECloudConfigAction.Remove) {
    await access.photos.remove({ projectId: access.projectId })
    return done({ text: 'Removed the project photo.', output: { photoUrl: null } })
  }
  if (args.path === undefined) return fail('path is required for this action')
  const path = isAbsolute(args.path) ? args.path : resolve(args.projectDirectory, args.path)
  const bytes = await bytesAt({ files: access.files, path, threadId: args.threadId })
  if (!(bytes instanceof Uint8Array)) return bytes
  const { photoUrl } = await access.photos.set({ projectId: access.projectId, bytes })
  return done({
    text: `Set the project photo from ${path}. It is at ${photoUrl}.`,
    output: { photoUrl },
  })
}
