import { mcpIconsOfView, sameMcpIcons } from '@dltech/atlas-plugin-mcp/client'
import type { SessionSnapshot } from '@dltech/atlas-client/stream'
import { useMemo } from 'react'

import type { McpIcons } from '../components/mcp-icons'
import { useStable } from './stable-values'

export const useMcpIcons = (view: SessionSnapshot['view']): McpIcons => {
  const pluginViews = view?.pluginViews
  const icons = useMemo(() => mcpIconsOfView(pluginViews ?? {}), [pluginViews])
  return useStable({ value: icons, same: sameMcpIcons })
}
