import { type CodeTokenLines, highlightTokens } from '@dltech/atlas-ui/lib/highlight-tokens'

export const MAX_HIGHLIGHT_CHARS = 20_000
export const MAX_HIGHLIGHT_LINES = 1_000
export const HIGHLIGHT_CACHE_LIMIT = 128

interface IFence {
  code: string
  language: string | undefined
  dark: boolean
}

export interface IHighlightResult {
  key: string
  tokens: CodeTokenLines | null
}

export const tokensForRequest = ({
  result,
  key,
}: {
  result: IHighlightResult | null
  key: string | null
}): CodeTokenLines | null => (result !== null && result.key === key ? result.tokens : null)

export const shouldHighlight = ({ closed, value }: { closed: boolean; value: string }): boolean =>
  closed && value.length <= MAX_HIGHLIGHT_CHARS && value.split('\n').length <= MAX_HIGHLIGHT_LINES

export const highlightKeyOf = ({ code, language, dark }: IFence): string =>
  `${dark ? 'dark' : 'light'}\u0000${language ?? ''}\u0000${code}`

const cache = new Map<string, Promise<CodeTokenLines | null>>()

export const cachedHighlightsOf = (fence: IFence): Promise<CodeTokenLines | null> => {
  const key = highlightKeyOf(fence)
  const cached = cache.get(key)

  if (cached !== undefined) {
    return cached
  }

  const pending = highlightTokens(fence).catch(() => null)
  cache.set(key, pending)

  const oldest = cache.keys().next()
  if (cache.size > HIGHLIGHT_CACHE_LIMIT && oldest.done !== true) {
    cache.delete(oldest.value)
  }

  return pending
}

export const highlightCacheSize = (): number => cache.size
