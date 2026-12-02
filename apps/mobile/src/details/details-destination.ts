import { ESessionFileLinkKind, type SessionFileLinkTarget } from '@dltech/atlas-core'

import { fileNameOf } from './sections/context-model'

export enum EDetailsDestination {
  File = 'file',
  Service = 'service',
  Shell = 'shell',
  Change = 'change',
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
  | { kind: EDetailsDestination.Service; sessionId: string; serviceId: string; title: string }
  | { kind: EDetailsDestination.Shell; sessionId: string; shellId: string; title: string }
  | {
      kind: EDetailsDestination.Change
      sessionId: string
      checkoutId: string
      path: string
      title: string
    }

export type TDetailsRouteParams = {
  id?: string | undefined
  title?: string | undefined
  path?: string | undefined
  checkoutId?: string | undefined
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
  [EDetailsDestination.Change]: { id: string; title: string; checkoutId: string; path: string }
}

export type TDetailsHref = {
  [Kind in EDetailsDestination]: {
    pathname: `/sessions/[id]/${Kind}`
    params: TDetailsHrefParams[Kind]
  }
}[EDetailsDestination]

export const detailsHrefOf = (destination: TDetailsDestination): TDetailsHref => {
  const base = { id: destination.sessionId, title: destination.title }
  if (destination.kind === EDetailsDestination.File) {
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
  if (destination.kind === EDetailsDestination.Change) {
    return {
      pathname: '/sessions/[id]/change',
      params: { ...base, checkoutId: destination.checkoutId, path: destination.path },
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
  if (kind === EDetailsDestination.Change) {
    if (params.path === undefined || params.checkoutId === undefined) return undefined
    return { kind, sessionId: id, checkoutId: params.checkoutId, path: params.path, title }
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
