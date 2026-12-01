'use client'

import { useEffect, useRef, type RefObject } from 'react'

import { track, trackBeforeUnload } from '@/lib/analytics/analytics'

import { startComposerFocusTrace, type ComposerFocusReport } from './composer-focus-trace'

const reportLoss = (report: ComposerFocusReport): void => {
  if (report.atUnload) trackBeforeUnload(report.event, report.props)
  else track(report.event, report.props)
}

export function useComposerFocusTrace(): RefObject<HTMLTextAreaElement | null> {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    const textarea = textareaRef.current
    if (textarea === null) return undefined
    return startComposerFocusTrace({ textarea, report: reportLoss })
  }, [])

  return textareaRef
}
