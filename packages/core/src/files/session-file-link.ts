import { fileLinkOf, normalizedFilePathOf } from './file-link'
import { sandboxAliasPathOf } from './sandbox-alias'

export enum ESessionFileLinkKind {
  Context = 'context',
  Workspace = 'workspace',
}

export type SessionFileLinkCheckout = { id: string; path: string }

export type SessionFileLinkTarget =
  | { kind: ESessionFileLinkKind.Context; path: string }
  | { kind: ESessionFileLinkKind.Workspace; checkoutId: string; path: string }

const CONTEXT_ENV_PREFIXES: readonly string[] = ['$ATLAS_CONTEXT_DIR/', '${ATLAS_CONTEXT_DIR}/']

const FLAT_CONTEXT_PREFIX = '/atlas/home/context/'

const withoutTrailingSlashes = (path: string): string => path.replace(/\/+$/, '')

const restOf = (args: { path: string; marker: string; at: number }): string | undefined => {
  const rest = args.path.slice(args.at + args.marker.length)
  return rest === '' ? undefined : rest
}

const contextRelativePathOf = (args: { path: string; sessionId: string }): string | undefined => {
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
  options: readonly SessionFileLinkCheckout[]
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

const decodedTargetOf = (href: string): string | undefined => {
  try {
    return decodeURIComponent(href.split('#')[0]?.split('?')[0] ?? '')
  } catch {
    return undefined
  }
}

export const contextPathOf = (args: { path: string; sessionId: string }): string | undefined => {
  if (!/^sandbox:/i.test(args.path)) return contextRelativePathOf(args)
  const alias = sandboxAliasPathOf(args.path)
  if (alias === undefined) return undefined
  const path = decodedTargetOf(alias)
  if (path === undefined) return undefined
  const relative = contextRelativePathOf({ path, sessionId: args.sessionId })
  return relative === undefined ? undefined : normalizedFilePathOf(relative)
}

const contextTargetOf = (path: string): SessionFileLinkTarget | undefined => {
  const normalized = normalizedFilePathOf(path)
  return normalized === undefined
    ? undefined
    : { kind: ESessionFileLinkKind.Context, path: normalized }
}

const workspaceTargetOf = (args: {
  checkoutId: string
  path: string
}): SessionFileLinkTarget | undefined => {
  const normalized = normalizedFilePathOf(args.path)
  return normalized === undefined
    ? undefined
    : { kind: ESessionFileLinkKind.Workspace, checkoutId: args.checkoutId, path: normalized }
}

export const sessionFileLinkTargetOf = (args: {
  href: string
  sessionId: string
  options: readonly SessionFileLinkCheckout[]
  selectedId: string | undefined
  base?: SessionFileLinkTarget
}): SessionFileLinkTarget | undefined => {
  const href = sandboxAliasPathOf(args.href) ?? args.href
  const link = fileLinkOf({ href, path: args.base?.path ?? '' })
  if (link === undefined || link === null) return undefined

  const path = decodedTargetOf(href)
  if (path === undefined) return undefined

  const context = contextRelativePathOf({ path, sessionId: args.sessionId })
  if (context !== undefined) return contextTargetOf(context)

  if (args.base === undefined) {
    const checkout = checkoutPathOf({ path, options: args.options, selectedId: args.selectedId })
    return checkout === undefined
      ? undefined
      : workspaceTargetOf({ checkoutId: checkout.checkoutId, path: checkout.path })
  }

  if (path.startsWith('/')) {
    const checkout = checkoutPathOf({ path, options: args.options, selectedId: args.selectedId })
    if (checkout !== undefined)
      return workspaceTargetOf({ checkoutId: checkout.checkoutId, path: checkout.path })
  }

  return args.base.kind === ESessionFileLinkKind.Context
    ? { kind: ESessionFileLinkKind.Context, path: link.path }
    : {
        kind: ESessionFileLinkKind.Workspace,
        checkoutId: args.base.checkoutId,
        path: link.path,
      }
}
