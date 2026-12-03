import { systemNotice } from '../../context/envelope'
import type { EventOfType } from '../../events/envelope'

export const mcpSignInGrantedContent = (event: EventOfType<'mcp-sign-in-granted'>): string =>
  `The operator signed in to the '${event.server}' MCP server. Its tools are ready.`

export const mcpSignInGrantedBlock = (event: EventOfType<'mcp-sign-in-granted'>): string =>
  systemNotice({ kind: 'mcp-sign-in-granted', content: mcpSignInGrantedContent(event) })
