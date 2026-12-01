import type { McpServerIcon } from '@dltech/atlas-plugin-mcp/client'
import { createContext, type ReactNode, useContext } from 'react'

import { McpServerMark } from './mcp-server-mark'

export type McpIcons = ReadonlyMap<string, McpServerIcon>

const NO_ICONS: McpIcons = new Map()

const McpIconsContext = createContext<McpIcons>(NO_ICONS)

export const McpIconsProvider = ({ icons, children }: { icons: McpIcons; children: ReactNode }) => (
  <McpIconsContext.Provider value={icons}>{children}</McpIconsContext.Provider>
)

export const TranscriptMcpMark = ({ server }: { server: string }) => (
  <McpServerMark server={server} icon={useContext(McpIconsContext).get(server)} />
)
