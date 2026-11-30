import { ECloudSetting, readResource } from '@dltech/atlas-plugin-sdk'
import { describe, expect, it } from 'bun:test'

import { pluginResourcesHook } from '../plugin-resources'
import {
  DIRECTORY,
  THREAD,
  rig,
  stringResource,
  versionsAt,
  type Rig,
} from './plugin-resources-rig'

const BOUND_MS = 60

type ResourceOptions = Parameters<typeof stringResource>[0]

const turnStartOf = async (turn: Rig): Promise<void> => {
  await pluginResourcesHook({ sync: turn.sync }).run({
    threadId: THREAD,
    projectDirectory: DIRECTORY,
  })
}

const gateOf = (): { promise: Promise<string>; open(value: string): void } => {
  let open = (_value: string): void => undefined
  const promise = new Promise<string>((resolve) => {
    open = resolve
  })
  return { promise, open }
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

const toolsOptionsOf = (args: {
  loads: string[]
  awaitsCloudChange: boolean
}): ResourceOptions => ({
  name: 'mcp-tools',
  loads: args.loads,
  value: () => 'tools v1',
  cloud: [ECloudSetting.McpServers],
  background: true,
  awaitsCloudChange: args.awaitsCloudChange,
})

const changedMcpVersions = (): ReturnType<typeof versionsAt> => ({
  ...versionsAt('v1'),
  [ECloudSetting.McpServers]: 'v2',
})

describe('a background resource that awaits a cloud change', () => {
  it('finishes loading before the turn starts when the setting changed', async () => {
    const loads: string[] = []
    const options = toolsOptionsOf({ loads, awaitsCloudChange: true })
    const tools = stringResource(options)
    const turn = rig({ resources: [tools], awaitBoundMs: 5_000 })
    await turn.run()

    const gate = gateOf()
    options.pending = gate.promise
    turn.daemon.setVersions(changedMcpVersions())
    let started = false
    const starting = turnStartOf(turn).then(() => {
      started = true
    })
    await sleep(20)
    expect(started).toBe(false)

    gate.open('tools v2')
    await starting

    expect(readResource({ ctx: turn.ctx, resource: tools })).toBe('tools v2')
    expect(loads).toEqual(['mcp-tools', 'mcp-tools'])
  })

  it('abandons a slow load at the bound and lets the turn proceed', async () => {
    const loads: string[] = []
    const options = toolsOptionsOf({ loads, awaitsCloudChange: true })
    const tools = stringResource(options)
    const turn = rig({ resources: [tools], awaitBoundMs: BOUND_MS })
    await turn.run()

    const gate = gateOf()
    options.pending = gate.promise
    turn.daemon.setVersions(changedMcpVersions())
    const began = Date.now()
    await turnStartOf(turn)

    expect(Date.now() - began).toBeGreaterThanOrEqual(BOUND_MS - 10)
    expect(readResource({ ctx: turn.ctx, resource: tools })).toBe('tools v1')

    gate.open('tools v2')
    await turn.settled()
    expect(readResource({ ctx: turn.ctx, resource: tools })).toBe('tools v2')
  })

  it('makes no wait and no extra load when the version did not change', async () => {
    const loads: string[] = []
    const options = toolsOptionsOf({ loads, awaitsCloudChange: true })
    const turn = rig({ resources: [stringResource(options)], awaitBoundMs: 5_000 })
    await turn.run()
    const reads = turn.daemon.versionReads()

    const began = Date.now()
    await turnStartOf(turn)

    expect(Date.now() - began).toBeLessThan(BOUND_MS)
    expect(turn.daemon.versionReads()).toBe(reads + 1)
    expect(loads).toEqual(['mcp-tools'])
  })

  it('stays in the background when the resource does not opt in', async () => {
    const loads: string[] = []
    const options = toolsOptionsOf({ loads, awaitsCloudChange: false })
    const tools = stringResource(options)
    const turn = rig({ resources: [tools], awaitBoundMs: 5_000 })
    await turn.run()

    const gate = gateOf()
    options.pending = gate.promise
    turn.daemon.setVersions(changedMcpVersions())
    await turnStartOf(turn)

    expect(readResource({ ctx: turn.ctx, resource: tools })).toBe('tools v1')

    gate.open('tools v2')
    await turn.settled()
  })

  it('goes on when the awaited load fails', async () => {
    const loads: string[] = []
    const options = toolsOptionsOf({ loads, awaitsCloudChange: true })
    const tools = stringResource(options)
    const turn = rig({ resources: [tools], awaitBoundMs: 5_000 })
    await turn.run()

    options.pending = Promise.reject(new Error('server down'))
    options.pending.catch(() => undefined)
    turn.daemon.setVersions(changedMcpVersions())
    await turnStartOf(turn)

    expect(readResource({ ctx: turn.ctx, resource: tools })).toBe('tools v1')
  })
})
