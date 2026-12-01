import { fileLinkOf } from '@dltech/atlas-core'

import type { CheckoutOption } from '../checkouts/checkout-options'
import { ESessionFileKind, type SessionFileTarget } from './context-viewer-state'

export enum EPaneOpen {
  Changes = 'changes',
  File = 'file',
  Context = 'context',
}

export type PaneOpenRequest = {
  kind: EPaneOpen
  path: string
  id: number
}

const CONTEXT_ENV_PREFIXES: readonly string[] = ['$ATLAS_CONTEXT_DIR/', '${ATLAS_CONTEXT_DIR}/']

const FLAT_CONTEXT_PREFIX = '/atlas/home/context/'

const withoutTrailingSlashes = (path: string): string => path.replace(/\/+$/, '')

const restOf = (args: { path: string; marker: string; at: number }): string | undefined => {
  const rest = args.path.slice(args.at + args.marker.length)
  return rest === '' ? undefined : rest
}

export const contextPathOf = (args: { path: string; sessionId: string }): string | undefined => {
  const leading = [...CONTEXT_ENV_PREFIXES, FLAT_CONTEXT_PREFIX].find((candidate) =>
    args.path.startsWith(candidate),
  )
  if (leading !== undefined) return restOf({ path: args.path, marker: leading, at: 0 })
  const marker = `/sessions/${args.sessionId}/context/`
  const at = args.path.indexOf(marker)
  if (at === -1) return undefined
  return restOf({ path: args.path, marker, at })
}

export const checkoutPathOf = (args: {
  path: string
  options: readonly CheckoutOption[]
  selectedId: string | undefined
}): { checkoutId: string; path: string } | undefined => {
  if (!args.path.startsWith('/')) {
    const relative = args.path.replace(/^\.\//, '')
    if (relative === '' || relative.startsWith('..') || args.selectedId === undefined)
      return undefined
    return { checkoutId: args.selectedId, path: relative }
  }
  const match = args.options
    .map((option) => ({ option, root: withoutTrailingSlashes(option.path) }))
    .filter(({ root }) => args.path === root || args.path.startsWith(`${root}/`))
    .sort((left, right) => right.root.length - left.root.length)[0]
  if (match === undefined) return undefined
  return { checkoutId: match.option.id, path: args.path.slice(match.root.length + 1) }
}

const decodedPathOf = (href: string): string | undefined => {
  const link = fileLinkOf({ href, path: '' })
  if (link === undefined || link === null) return undefined
  try {
    return decodeURIComponent(href.split('#')[0]?.split('?')[0] ?? '')
  } catch {
    return undefined
  }
}

const normalizedPathOf = (path: string): string | undefined => {
  const link = fileLinkOf({ href: path, path: '' })
  return link === undefined || link === null ? undefined : link.path
}

export const sessionFileTargetOf = (args: {
  href: string
  sessionId: string
  options: readonly CheckoutOption[]
  selectedId: string | undefined
}): SessionFileTarget | undefined => {
  const path = decodedPathOf(args.href)
  if (path === undefined) return undefined

  const context = contextPathOf({ path, sessionId: args.sessionId })
  if (context !== undefined) {
    const contextPath = normalizedPathOf(context)
    return contextPath === undefined
      ? undefined
      : { kind: ESessionFileKind.Context, path: contextPath }
  }

  const checkout = checkoutPathOf({ path, options: args.options, selectedId: args.selectedId })
  if (checkout === undefined) return undefined
  const checkoutPath = normalizedPathOf(checkout.path)
  if (checkoutPath === undefined) return undefined
  return { kind: ESessionFileKind.Workspace, checkoutId: checkout.checkoutId, path: checkoutPath }
}
