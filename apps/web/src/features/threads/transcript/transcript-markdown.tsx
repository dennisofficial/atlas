'use client'

import { useCallback, useEffect, useRef } from 'react'

import { MessageResponse, type MessageResponseProps } from '@dltech/atlas-ui/ai/message-response'

import { useCheckoutChoiceOptional } from '../../sessions/checkouts/checkout-choice-context'
import { sessionFileTargetOf } from '../../sessions/panel/pane-open'
import { useSessionPaneOptional } from '../../sessions/panel/pane-value'
import { ELinkClickTarget, previewLinkRouteOf } from '../data/preview-link'
import { usePreviewsContext } from '../panel/previews-context'
import { TranscriptLocalFile } from './transcript-local-file'
import { TranscriptLocalImage } from './transcript-local-image'

const isAppLink = (href: string): boolean => {
  try {
    return new URL(href).origin === window.location.origin
  } catch {
    return false
  }
}

export function TranscriptMarkdown(props: Omit<MessageResponseProps, 'onLinkClick'>) {
  const previews = usePreviewsContext()
  const pane = useSessionPaneOptional()
  const choice = useCheckoutChoiceOptional()
  const latest = useRef({ previews, pane, choice })
  useEffect(() => {
    latest.current = { previews, pane, choice }
  }, [previews, pane, choice])
  const handleLinkClick: NonNullable<MessageResponseProps['onLinkClick']> = useCallback(
    ({ href, event }) => {
      const current = latest.current
      if (current.pane !== null) {
        const target = sessionFileTargetOf({
          href,
          sessionId: current.pane.sessionId,
          options: current.choice?.options ?? [],
          selectedId: current.choice?.selectedId,
        })
        if (target !== undefined) {
          event.preventDefault()
          current.pane.fileViewer.open(target)
          return
        }
      }
      if (isAppLink(href)) return
      const { ports, openUrl } = current.previews
      const route = previewLinkRouteOf({ href, ports, click: event })
      if (route === null) return
      event.preventDefault()
      if (route.target === ELinkClickTarget.Browser) {
        window.open(route.url, '_blank', 'noopener,noreferrer')
        return
      }
      openUrl(route.url)
    },
    [],
  )
  return (
    <MessageResponse
      {...props}
      onLinkClick={handleLinkClick}
      localImage={TranscriptLocalImage}
      localFile={TranscriptLocalFile}
      cacheAllImages
    />
  )
}
