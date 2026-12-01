import type { CheckoutOption } from '../checkouts/checkout-options'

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
