import { describe, expect, it } from 'bun:test'

import { ToolSearchTool } from '@dltech/atlas-agent'
import { EToolEffect, type ToolDefinition } from '@dltech/atlas-core'
import { runsInParallel } from '@dltech/atlas-tool-view'
import { BashTool } from '@dltech/atlas-tools/bash'
import { EditTool } from '@dltech/atlas-tools/edit'
import { GlobTool } from '@dltech/atlas-tools/glob'
import { GrepTool } from '@dltech/atlas-tools/grep'
import { MultiEditTool } from '@dltech/atlas-tools/multi-edit'
import { ReadTool } from '@dltech/atlas-tools/read'
import { SerializedWrites } from '@dltech/atlas-tools/write-guard'
import { WriteTool } from '@dltech/atlas-tools/write'
import {
  DaemonAgentFileSystemPort,
  DaemonFileSystemPort,
  DaemonProcessPort,
  RemoteCalls,
  systemTimers,
} from '@dltech/atlas-host'

import { composedPluginsOf } from '../registered-plugins'
import { podContextOf } from '../testing/pod-context'

const CHANGES_THE_WORLD: ReadonlySet<EToolEffect> = new Set([
  EToolEffect.Write,
  EToolEffect.Destructive,
])

const hostRunsInParallel = (tool: ToolDefinition): boolean =>
  tool.isConcurrencySafe !== undefined && !CHANGES_THE_WORLD.has(tool.effect)

const daemonTools = (): readonly ToolDefinition[] => {
  const calls = new RemoteCalls({
    sessionId: 's-parallel-tools',
    token: 'token',
    connector: () => Promise.reject(new Error('this spec never reaches a pod')),
    timers: systemTimers,
    onFenced: () => {},
  })
  const agentFiles = new DaemonAgentFileSystemPort({ calls })
  const processes = new DaemonProcessPort({ calls })
  const guard = new SerializedWrites()
  return [
    new ReadTool({ files: agentFiles }),
    new GrepTool(processes, agentFiles),
    new GlobTool(agentFiles),
    new WriteTool(guard, agentFiles),
    new EditTool(guard, agentFiles),
    new MultiEditTool(guard, agentFiles),
    new BashTool({
      launcher: { launch: () => Promise.reject(new Error('unused')) },
      files: new DaemonFileSystemPort({ calls }),
      processes,
    }),
  ]
}

describe('the tools a transcript shows as parallel', () => {
  it('are the ones the host runs in parallel', () => {
    const composed = composedPluginsOf({
      jinaApiKey: undefined,
      databaseUrl: 'postgres://u:p@localhost/atlas',
      secretsEncryptionKey: 'k'.repeat(64),
    })
    const tools = [
      ...daemonTools(),
      ...composed.pod.tools(podContextOf('s-1')),
      new ToolSearchTool(() => []),
    ]

    const disagreeing = tools.filter(
      (tool) => hostRunsInParallel(tool) !== runsInParallel(tool.name),
    )

    expect(disagreeing.map((tool) => tool.name)).toEqual([])
  })
})
