import type { FileSnapshot } from '@dltech/atlas-client/transcript'
import { ESessionFileLinkKind, type SessionFileLinkTarget } from '@dltech/atlas-core'

import { type TSnapshotFileHref, snapshotFileHrefOf } from '../thread/files/snapshot-link'
import { fileNameOf } from './sections/context-model'

export enum EDetailsDestination {
  File = 'file',
  Service = 'service',
  Shell = 'shell',
}

export const DETAILS_ROUTE_SEGMENTS: readonly string[] = Object.values(EDetailsDestination)

export const DETAILS_ROUTE_NAMES: readonly string[] = DETAILS_ROUTE_SEGMENTS.map(
  (segment) => `[id]/${segment}`,
)

const SESSION_FILE_ROUTE_NAME = 'session-file'

export type TDetailsDestination =
  | {
      kind: EDetailsDestination.File
      sessionId: string
      path: string
      title: string
      checkoutId?: string | undefined
    }
  | {
      kind: EDetailsDestination.File
      sessionId: string
      snapshot: FileSnapshot
      title: string
    }
  | { kind: EDetailsDestination.Service; sessionId: string; serviceId: string; title: string }
  | { kind: EDetailsDestination.Shell; sessionId: string; shellId: string; title: string }

export type TDetailsRouteParams = {
  id?: string | undefined
  title?: string | undefined
  path?: string | undefined
  checkoutId?: string | undefined
  snapshot?: string | undefined
  name?: string | undefined
  source?: string | undefined
  serviceId?: string | undefined
  shellId?: string | undefined
}

type TDetailsHrefParams = {
  [EDetailsDestination.File]: {
    id: string
    title: string
    path: string
    checkoutId?: string | undefined
  }
  [EDetailsDestination.Service]: { id: string; title: string; serviceId: string }
  [EDetailsDestination.Shell]: { id: string; title: string; shellId: string }
}

export type TDetailsHref =
  | {
      [Kind in EDetailsDestination]: {
        pathname: `/sessions/[id]/${Kind}`
        params: TDetailsHrefParams[Kind]
      }
    }[EDetailsDestination]
  | TSnapshotFileHref

export const detailsHrefOf = (destination: TDetailsDestination): TDetailsHref => {
  const base = { id: destination.sessionId, title: destination.title }
  if (destination.kind === EDetailsDestination.File) {
    if ('snapshot' in destination) {
      return snapshotFileHrefOf({
        sessionId: destination.sessionId,
        snapshot: destination.snapshot,
      })
    }
    return {
      pathname: '/sessions/[id]/file',
      params: {
        ...base,
        path: destination.path,
        ...(destination.checkoutId === undefined ? {} : { checkoutId: destination.checkoutId }),
      },
    }
  }
  if (destination.kind === EDetailsDestination.Service) {
    return {
      pathname: '/sessions/[id]/service',
      params: { ...base, serviceId: destination.serviceId },
    }
  }
  return { pathname: '/sessions/[id]/shell', params: { ...base, shellId: destination.shellId } }
}

export const detailsDestinationOf = (args: {
  kind: EDetailsDestination
  params: TDetailsRouteParams
}): TDetailsDestination | undefined => {
  const { kind, params } = args
  const { id, title = '' } = params
  if (id === undefined) return undefined
  if (kind === EDetailsDestination.File) {
    if (params.snapshot !== undefined && params.name !== undefined) {
      return {
        kind,
        sessionId: id,
        snapshot: {
          uploadId: params.snapshot,
          name: params.name,
          ...(params.source === undefined ? {} : { source: params.source }),
        },
        title,
      }
    }
    if (params.path === undefined) return undefined
    return {
      kind,
      sessionId: id,
      path: params.path,
      title,
      ...(params.checkoutId === undefined ? {} : { checkoutId: params.checkoutId }),
    }
  }
  if (kind === EDetailsDestination.Service) {
    if (params.serviceId === undefined) return undefined
    return { kind, sessionId: id, serviceId: params.serviceId, title }
  }
  if (params.shellId === undefined) return undefined
  return { kind, sessionId: id, shellId: params.shellId, title }
}

export type TSessionFileRootHref = {
  pathname: '/session-file'
  params: { id: string; title: string; path: string; checkoutId?: string | undefined }
}

export const sessionFileRootHrefOf = (args: {
  sessionId: string
  target: SessionFileLinkTarget
}): TSessionFileRootHref => {
  const params = {
    id: args.sessionId,
    title: fileNameOf(args.target.path),
    path: args.target.path,
  }
  if (args.target.kind === ESessionFileLinkKind.Context) {
    return { pathname: '/session-file', params }
  }
  return {
    pathname: '/session-file',
    params: { ...params, checkoutId: args.target.checkoutId },
  }
}

export const keepsDetailsOpenOnBlur = (topRouteName: string | undefined): boolean =>
  topRouteName !== undefined &&
  (topRouteName === SESSION_FILE_ROUTE_NAME || DETAILS_ROUTE_NAMES.includes(topRouteName))
