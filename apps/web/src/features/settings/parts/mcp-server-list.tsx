'use client'

import { EllipsisIcon, PlugIcon } from 'lucide-react'

import { mcpServerTitleOf } from '@dltech/atlas-core'
import { McpServerMark } from '@dltech/atlas-ui/ai/mcp-server-mark'
import { Badge } from '@dltech/atlas-ui/components/badge'
import { Button } from '@dltech/atlas-ui/components/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@dltech/atlas-ui/components/dropdown-menu'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@dltech/atlas-ui/components/empty'
import { Switch } from '@dltech/atlas-ui/components/switch'

import { McpMoveItem } from './mcp-move-item'
import { McpOauthControl, McpSignOutItem } from './mcp-oauth-control'
import type { McpMove } from '../data/shared/use-mcp-move'
import type { McpOauth } from '../data/shared/use-mcp-oauth'
import type { McpServer } from '../fixtures/settings-mcp'
import { Mono, SettingsRow } from '../settings-layout'

export function McpServerList({
  servers,
  onToggle,
  onRemove,
  move,
  auth,
}: {
  servers: McpServer[]
  onToggle: (change: { id: string; enabled: boolean }) => void
  onRemove: (id: string) => void
  move: McpMove
  auth: McpOauth
}) {
  if (servers.length === 0) {
    return (
      <Empty variant="outline">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <PlugIcon />
          </EmptyMedia>
          <EmptyTitle>No MCP servers configured</EmptyTitle>
          <EmptyDescription>Add a server to give threads extra tools.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <>
      {servers.map((server) => {
        const title = mcpServerTitleOf(server.id)
        return (
          <SettingsRow
            key={server.id}
            title={
              <>
                <McpServerMark server={server.id} icon={server.icon} />
                <span className="text-sm font-medium">{title}</span>
                <Badge variant="outline">{server.transport}</Badge>
                {server.proxy === true ? <Badge variant="outline">Mac</Badge> : null}
              </>
            }
            description={
              <Mono className="block truncate text-muted-foreground">{server.target}</Mono>
            }
            control={
              <>
                <McpOauthControl
                  serverId={server.id}
                  server={server.enabled ? auth.cloudServer(server.id) : undefined}
                  auth={auth}
                />
                <Switch
                  size="sm"
                  aria-label={`Enable ${title}`}
                  checked={server.enabled}
                  onCheckedChange={(enabled) => onToggle({ id: server.id, enabled })}
                />
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button variant="ghost" size="icon-sm" aria-label={`${title} actions`} />
                    }
                  >
                    <EllipsisIcon />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-40">
                    <McpSignOutItem server={auth.cloudServer(server.id)} auth={auth} />
                    <McpMoveItem name={server.id} move={move} />
                    <DropdownMenuItem variant="destructive" onClick={() => onRemove(server.id)}>
                      Remove
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            }
          />
        )
      })}
    </>
  )
}
