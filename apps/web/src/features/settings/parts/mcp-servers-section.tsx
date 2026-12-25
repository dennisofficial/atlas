'use client'

import { toast } from 'sonner'

import { useMcpMove } from '../data/shared/use-mcp-move'
import { useMcpOauth } from '../data/shared/use-mcp-oauth'
import { SettingsSection } from '../settings-layout'
import { McpAddDialog } from './mcp-add-dialog'
import { McpOauthResult } from './mcp-oauth-result'
import { McpServerList } from './mcp-server-list'
import type { McpStore } from './mcp-store'

const PERSONAL_SCOPE = { kind: 'user' } as const

export function McpServersSection({
  title = 'MCP servers',
  description,
  store,
}: {
  title?: string
  description: string
  store: McpStore
}) {
  const auth = useMcpOauth()
  const move = useMcpMove(PERSONAL_SCOPE)
  const run = async (work: () => Promise<void>) => {
    try {
      await work()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the change')
    }
  }

  return (
    <SettingsSection
      title={title}
      description={description}
      actions={<McpAddDialog onAdd={(draft) => void run(() => store.add(draft))} />}
    >
      <McpOauthResult owner={auth.owner} reload={auth.reload} />
      <McpServerList
        auth={auth}
        move={move}
        servers={store.servers}
        onToggle={(change) => void run(() => store.toggle(change))}
        onRemove={(id) => void run(() => store.remove(id))}
      />
    </SettingsSection>
  )
}
