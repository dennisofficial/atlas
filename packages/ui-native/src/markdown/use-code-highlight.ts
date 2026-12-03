import { type CodeTokenLines } from '@dltech/atlas-ui/lib/highlight-tokens'
import { useEffect, useState } from 'react'

import {
  cachedHighlightsOf,
  highlightKeyOf,
  type IHighlightResult,
  tokensForRequest,
} from './code-highlight'

export const useCodeHighlight = ({
  code,
  language,
  dark,
  highlightable,
}: {
  code: string
  language: string | undefined
  dark: boolean
  highlightable: boolean
}): CodeTokenLines | null => {
  const key = highlightable ? highlightKeyOf({ code, language, dark }) : null
  const [result, setResult] = useState<IHighlightResult | null>(null)

  useEffect(() => {
    if (key === null) {
      return
    }
    let active = true
    void cachedHighlightsOf({ code, language, dark }).then((tokens) => {
      if (active) {
        setResult({ key, tokens })
      }
    })
    return () => {
      active = false
    }
  }, [key, code, language, dark])

  return tokensForRequest({ result, key })
}
