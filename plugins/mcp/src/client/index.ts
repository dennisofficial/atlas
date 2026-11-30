import type { ClientSlot } from '@dltech/atlas-plugin-sdk'

import { mcpSignInEntries } from './sign-in-entry'

export { mcpIconsOfView, sameMcpIcons } from './mcp-icons'
export type { McpServerIcon } from '../core/row'
export { mcpSignInEntries, signInRetryTextOf } from './sign-in-entry'

export const mcpClient: ClientSlot = {
  hooks: [
    {
      name: 'mcp-roster',
      appliesTo: (event) => event.type.startsWith('mcp-server-'),
    },
  ],
  entryFolds: [mcpSignInEntries],
}
