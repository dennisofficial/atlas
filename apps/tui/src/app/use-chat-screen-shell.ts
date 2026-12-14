import { useRef, useState } from 'react'

import type { ChatScreenHostProps } from './chat-screen-host-props'
import type { ComposerRestore } from './composer-restore'
import { MIN_TRANSCRIPT_WIDTH } from '../ui/theme'
import { sidebarWidth } from '../ui/sidebar-width-store'
import { useAttachmentDownloadSession } from '../ui/use-attachment-download-session'
import { useToolPictureSession } from '../ui/use-tool-picture-session'

export type ChatScreenShell = {
  sidebarOpen: boolean
  setSidebarOpen: (update: (open: boolean) => boolean) => void
  contentWidth: number
  restoreText: { current: ComposerRestore }
}

export function useChatScreenShell(
  props: Pick<ChatScreenHostProps, 'client' | 'sessionId' | 'width'>,
): ChatScreenShell {
  useToolPictureSession({ api: props.client.api, sessionId: props.sessionId })
  useAttachmentDownloadSession({ api: props.client.api, sessionId: props.sessionId })
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const contentWidth = sidebarOpen
    ? Math.max(MIN_TRANSCRIPT_WIDTH, props.width - sidebarWidth())
    : props.width
  const restoreText = useRef<ComposerRestore>(() => undefined)
  return { sidebarOpen, setSidebarOpen, contentWidth, restoreText }
}
