'use client'

import { useEffect, useMemo, useState, type ReactNode } from 'react'

import { type DiffSide, type DiffSides, diffSides, placeHighlighted } from '#lib/diff-sides'
import { loadHighlighter } from '#lib/highlighter'

import type { DiffLine } from '../diff-viewer'

export type { DiffSide, DiffSides }
export { diffSides, placeHighlighted }

interface HighlightedSides {
  language: string
  olderText: string
  newerText: string
  older: ReactNode[]
  newer: ReactNode[]
}

export function useDiffHighlight(args: {
  lines: readonly DiffLine[]
  language: string | null
}): (ReactNode | null)[] | null {
  const { lines, language } = args
  const sides = useMemo(() => diffSides(lines), [lines])
  const olderText = sides.older.texts.join('\n')
  const newerText = sides.newer.texts.join('\n')
  const [result, setResult] = useState<HighlightedSides | null>(null)

  useEffect(() => {
    if (language === null) return undefined
    let cancelled = false
    loadHighlighter(language)
      .then((highlighter) => {
        if (cancelled || highlighter === null) return
        setResult({
          language,
          olderText,
          newerText,
          older: highlighter.highlight(olderText).lines,
          newer: highlighter.highlight(newerText).lines,
        })
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [language, olderText, newerText])

  const current =
    result !== null &&
    result.language === language &&
    result.olderText === olderText &&
    result.newerText === newerText
  if (!current) return null

  return placeHighlighted({
    lineCount: lines.length,
    sides: [
      { side: sides.older, highlighted: result.older },
      { side: sides.newer, highlighted: result.newer },
    ],
  })
}
