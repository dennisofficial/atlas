'use client'

import { useCallback } from 'react'

import { fileLinkOf } from '@dltech/atlas-core'
import { MessageResponse, type MessageResponseProps } from '@dltech/atlas-ui/ai/message-response'

import { ERenderKind } from './context-model'
import { HtmlFrame } from './html-view'

export function RenderedFile(props: {
  kind: ERenderKind
  content: string
  path: string
  onFileLink?: (path: string) => void
}) {
  const { kind, content, path, onFileLink } = props
  const handleLinkClick = useCallback<NonNullable<MessageResponseProps['onLinkClick']>>(
    ({ href, event }) => {
      if (onFileLink === undefined) return
      const link = fileLinkOf({ href, path })
      if (link === undefined) return
      event.preventDefault()
      if (link === null) return
      onFileLink(link.path)
    },
    [onFileLink, path],
  )
  if (kind === ERenderKind.Html) return <HtmlFrame html={content} title={path} />
  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto w-full max-w-3xl px-4 py-6">
        <MessageResponse onLinkClick={onFileLink === undefined ? undefined : handleLinkClick}>
          {content}
        </MessageResponse>
      </div>
    </div>
  )
}
