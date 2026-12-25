'use client'

import Link from 'next/link'
import { ArrowUpRightIcon, EllipsisIcon, PlugIcon } from 'lucide-react'

import { mcpServerTitleOf } from '@dltech/atlas-core'
import { McpServerMark } from '@dltech/atlas-ui/ai/mcp-server-mark'
import { Badge } from '@dltech/atlas-ui/components/badge'
import { Button } from '@dltech/atlas-ui/components/button'
import { CardRow } from '@dltech/atlas-ui/components/card'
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
import { cn } from '@dltech/atlas-ui/lib/utils'

import { SourceLabel } from '@/features/settings/parts/layers/source-label'
import { QueryGate } from '@/features/settings/data/shared/query-gate'
import { rowOfServer, type McpRow } from '@/features/settings/data/shared/mcp-mapping'
import { runAction } from '@/features/settings/data/shared/run-action'
import { useMcpLayers } from '@/features/settings/data/shared/use-layers'
import { useMcpMove, type McpMove } from '@/features/settings/data/shared/use-mcp-move'
import { useMcpOauth, type McpOauth } from '@/features/settings/data/shared/use-mcp-oauth'
import {
  InheritedLayers,
  InheritedRow,
} from '@/features/settings/parts/layers/inherited-layer-section'
import { McpMoveItem } from '@/features/settings/parts/mcp-move-item'
import { McpOauthControl, McpSignOutItem } from '@/features/settings/parts/mcp-oauth-control'
import { McpOauthResult } from '@/features/settings/parts/mcp-oauth-result'
import { useSettingsScope, type SettingsScope } from '@/features/settings/scope/settings-scope'
import { EQueryState } from '@/lib/use-cloud-query'

import { useScopedMcp, type ScopedMcp } from './data/use-scoped-mcp'
import { AddMcpServerDialog, type McpServerDraft } from './mcp-add-dialog'
import { McpPageSkeleton } from './project-skeletons'
import { SettingsSection } from '@/features/settings/settings-layout'

export function ServerRow({
  server,
  onToggle,
  onRemove,
  move,
  auth,
}: {
  server: McpRow
  onToggle: (enabled: boolean) => void
  onRemove: () => void
  move: McpMove
  auth: McpOauth | null
}) {
  const title = mcpServerTitleOf(server.id)
  const connected = auth === null || !server.enabled ? undefined : auth.cloudServer(server.id)
  return (
    <CardRow className={cn('flex-row items-center', !server.enabled && 'opacity-60')}>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-center gap-2">
          <McpServerMark server={server.id} icon={server.icon} />
          <span className="text-sm font-medium">{title}</span>
          <Badge variant="outline">{server.kind}</Badge>
          {server.proxy === true ? <Badge variant="outline">Mac</Badge> : null}
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span aria-hidden className="size-1.5 rounded-full bg-muted-foreground/40" />
            Not checked
          </span>
        </span>
        <span className="truncate font-mono text-xs text-muted-foreground">{server.target}</span>
      </div>
      <McpOauthControl serverId={server.id} server={connected} auth={auth} />
      <Switch aria-label={`Enable ${title}`} checked={server.enabled} onCheckedChange={onToggle} />
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${title}`} />}
        >
          <EllipsisIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <McpSignOutItem server={connected} auth={auth} />
          <McpMoveItem name={server.id} move={move} />
          <DropdownMenuItem variant="destructive" onClick={onRemove}>
            Remove
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </CardRow>
  )
}

function ServersEmpty() {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <PlugIcon />
        </EmptyMedia>
        <EmptyTitle>No MCP servers yet</EmptyTitle>
        <EmptyDescription>
          Add one here to make it available to every thread in this scope.
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}

function InheritedMcp({ scope }: { scope: SettingsScope }) {
  const layers = useMcpLayers(scope)
  if (layers.state !== EQueryState.Ready) return null
  return (
    <InheritedLayers
      layers={layers.data}
      scope={scope}
      page="mcp"
      keyOf={(server) => server.name}
      renderRow={({ item, source }) => {
        const row = rowOfServer(item)
        return (
          <InheritedRow key={item.name} shadow={item.overriddenBy}>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="flex items-center gap-2">
                <McpServerMark server={item.name} icon={row.icon} />
                <span className="text-sm font-medium">{mcpServerTitleOf(item.name)}</span>
                <Badge variant="outline">{row.kind}</Badge>
              </span>
              <span className="truncate font-mono text-xs text-muted-foreground">{row.target}</span>
            </div>
            <SourceLabel source={source} />
          </InheritedRow>
        )
      }}
    />
  )
}

function McpContent({
  scope,
  servers,
  mcp,
  auth,
}: {
  scope: SettingsScope
  servers: readonly McpRow[]
  mcp: ScopedMcp
  auth: McpOauth | null
}) {
  const move = useMcpMove(
    scope.kind === 'group'
      ? { kind: 'group', id: scope.groupId }
      : { kind: 'project', id: scope.projectId },
  )
  const handleAdd = (draft: McpServerDraft) =>
    void runAction({ work: () => mcp.add(draft), success: `Saved ${mcpServerTitleOf(draft.id)}` })
  const handleToggle = (args: { id: string; enabled: boolean }) =>
    void runAction({ work: () => mcp.toggle(args) })
  const handleRemove = (id: string) =>
    void runAction({ work: () => mcp.remove(id), success: `Removed ${mcpServerTitleOf(id)}` })
  return (
    <SettingsSection
      title="Servers"
      actions={
        <>
          <Button
            variant="ghost"
            size="sm"
            nativeButton={false}
            render={<Link href="/settings/integrations" />}
          >
            Personal MCP settings
            <ArrowUpRightIcon data-icon="inline-end" />
          </Button>
          <AddMcpServerDialog onAdd={handleAdd} />
        </>
      }
    >
      {auth === null ? null : <McpOauthResult owner={auth.owner} reload={auth.reload} />}
      {servers.length === 0 ? (
        <ServersEmpty />
      ) : (
        servers.map((server) => (
          <ServerRow
            key={server.id}
            server={server}
            auth={auth}
            move={move}
            onToggle={(enabled) => handleToggle({ id: server.id, enabled })}
            onRemove={() => handleRemove(server.id)}
          />
        ))
      )}
    </SettingsSection>
  )
}

function McpScopePage({ scope, auth }: { scope: SettingsScope; auth: McpOauth | null }) {
  const mcp = useScopedMcp(scope)
  return (
    <>
      <InheritedMcp scope={scope} />
      <QueryGate query={mcp.query} label="MCP servers" skeleton={<McpPageSkeleton />}>
        {(rows) => <McpContent scope={scope} servers={rows} mcp={mcp} auth={auth} />}
      </QueryGate>
    </>
  )
}

function ScopedMcpPage({ scope }: { scope: SettingsScope }) {
  const auth = useMcpOauth(
    scope.kind === 'group'
      ? { kind: 'group', groupId: scope.groupId }
      : { kind: 'project', projectId: scope.projectId },
  )
  return <McpScopePage scope={scope} auth={auth} />
}

export function McpPage() {
  return <ScopedMcpPage scope={useSettingsScope()} />
}
