export enum EDetailsDestination {
  File = 'file',
  Service = 'service',
  Shell = 'shell',
}

export const DETAILS_ROUTE_SEGMENTS: readonly string[] = Object.values(EDetailsDestination)

export const DETAILS_ROUTE_NAMES: readonly string[] = DETAILS_ROUTE_SEGMENTS.map(
  (segment) => `[id]/${segment}`,
)

export type TDetailsDestination =
  | { kind: EDetailsDestination.File; sessionId: string; path: string; title: string }
  | { kind: EDetailsDestination.Service; sessionId: string; serviceId: string; title: string }
  | { kind: EDetailsDestination.Shell; sessionId: string; shellId: string; title: string }

export type TDetailsRouteParams = {
  id?: string | undefined
  title?: string | undefined
  path?: string | undefined
  serviceId?: string | undefined
  shellId?: string | undefined
}

type TDetailsHrefParams = {
  [EDetailsDestination.File]: { id: string; title: string; path: string }
  [EDetailsDestination.Service]: { id: string; title: string; serviceId: string }
  [EDetailsDestination.Shell]: { id: string; title: string; shellId: string }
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
    return { pathname: '/sessions/[id]/file', params: { ...base, path: destination.path } }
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
    if (params.path === undefined) return undefined
    return { kind, sessionId: id, path: params.path, title }
  }
  if (kind === EDetailsDestination.Service) {
    if (params.serviceId === undefined) return undefined
    return { kind, sessionId: id, serviceId: params.serviceId, title }
  }
  if (params.shellId === undefined) return undefined
  return { kind, sessionId: id, shellId: params.shellId, title }
}

export const keepsDetailsOpenOnBlur = (topRouteName: string | undefined): boolean =>
  topRouteName !== undefined && DETAILS_ROUTE_NAMES.includes(topRouteName)
