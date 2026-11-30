'use client'

import { createContext, useContext, useRef, type ReactNode } from 'react'

import { sameMcpIcons, type McpServerIcon } from '@dltech/atlas-plugin-mcp/client'
import { McpServerMark } from '@dltech/atlas-ui/ai/mcp-server-mark'

type McpIcons = ReadonlyMap<string, McpServerIcon>

const NO_ICONS: McpIcons = new Map()

const McpIconsContext = createContext<McpIcons>(NO_ICONS)

export function McpIconsProvider({ icons, children }: { icons: McpIcons; children: ReactNode }) {
  const kept = useRef(icons)
  if (!sameMcpIcons(kept.current, icons)) kept.current = icons
  return <McpIconsContext.Provider value={kept.current}>{children}</McpIconsContext.Provider>
}

export function TranscriptMcpMark({ server }: { server: string }) {
  const icon = useContext(McpIconsContext).get(server)
  return <McpServerMark server={server} icon={icon} />
}
