import { fileLinkOf, sessionFileLinkTargetOf, type SessionFileLinkTarget } from '@dltech/atlas-core'

export type FileLinkCheckoutRoot = { id: string; path: string; updatedAt: number }

export type FileLinkPressArgs = {
  sessionId: string
  base?: SessionFileLinkTarget | undefined
  readCheckouts: () => Promise<readonly FileLinkCheckoutRoot[]>
  open: (target: SessionFileLinkTarget) => void
  unavailable: (message?: string) => void
}

export const newestPerRootOf = (roots: readonly FileLinkCheckoutRoot[]): FileLinkCheckoutRoot[] => {
  const newest = new Map<string, FileLinkCheckoutRoot>()
  for (const root of roots) {
    const kept = newest.get(root.path)
    if (kept === undefined || kept.updatedAt <= root.updatedAt) newest.set(root.path, root)
  }
  return [...newest.values()]
}

export const newestOf = (
  roots: readonly FileLinkCheckoutRoot[],
): FileLinkCheckoutRoot | undefined =>
  roots.reduce<FileLinkCheckoutRoot | undefined>(
    (newest, root) => (newest === undefined || newest.updatedAt <= root.updatedAt ? root : newest),
    undefined,
  )

const messageOf = (failure: unknown): string | undefined =>
  failure instanceof Error ? failure.message : undefined

const rootedHrefOf = (href: string): boolean => {
  try {
    return decodeURIComponent(href.split('#')[0]?.split('?')[0] ?? '').startsWith('/')
  } catch {
    return false
  }
}

export const fileLinkPressOf = (args: FileLinkPressArgs): ((href: string) => boolean) => {
  const { sessionId, base, readCheckouts, open, unavailable } = args
  const pressCheckoutLink = (href: string) => {
    void readCheckouts()
      .then((roots) => {
        const newest = newestPerRootOf(roots)
        const target = sessionFileLinkTargetOf({
          href,
          sessionId,
          options: newest,
          selectedId: newestOf(newest)?.id,
          base,
        })
        if (target === undefined) return unavailable()
        open(target)
      })
      .catch((failure: unknown) => unavailable(messageOf(failure)))
  }
  const openScopedLink = (targetArgs: {
    href: string
    base?: SessionFileLinkTarget | undefined
  }): boolean => {
    const target = sessionFileLinkTargetOf({
      href: targetArgs.href,
      sessionId,
      options: [],
      selectedId: undefined,
      base: targetArgs.base,
    })
    if (target === undefined) return false
    open(target)
    return true
  }
  return (href) => {
    const link = fileLinkOf({ href, path: base?.path ?? '' })
    if (link === undefined) return false
    if (link === null) {
      unavailable()
      return true
    }
    if (openScopedLink({ href })) return true
    if (base !== undefined && !rootedHrefOf(href)) {
      if (!openScopedLink({ href, base })) unavailable()
      return true
    }
    pressCheckoutLink(href)
    return true
  }
}
