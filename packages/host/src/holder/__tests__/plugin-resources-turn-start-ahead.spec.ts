import { ECloudSetting, readResource, type PodResource } from '@dltech/atlas-plugin-sdk'
import { describe, expect, it } from 'bun:test'
import { z } from 'zod'

import { pluginResourcesHook } from '../plugin-resources'
import {
  DIRECTORY,
  THREAD,
  agentsRootOf,
  rig,
  skillsOf,
  snapshotEventOf,
  versionsAt,
  type Rig,
} from './plugin-resources-rig'

const BOUND_MS = 80

type Gate<T> = { promise: Promise<T>; open(value: T): void }

const gateOf = <T>(): Gate<T> => {
  let open = (_value: T): void => undefined
  const promise = new Promise<T>((resolve) => {
    open = resolve
  })
  return { promise, open: (value) => open(value) }
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

const turnStartOf = (turn: Rig): Promise<unknown> =>
  Promise.resolve(
    pluginResourcesHook({ sync: turn.sync }).run({
      threadId: THREAD,
      projectDirectory: DIRECTORY,
    }),
  )

type Observed = { loads: number; active: number; most: number; sandboxReady: boolean }

const toolsOf = (args: {
  observed: Observed
  loading?: (() => Promise<string>) | undefined
  watched?: boolean | undefined
}): PodResource<string> => ({
  name: 'mcp-tools',
  schema: z.string(),
  cloud: [ECloudSetting.McpServers],
  background: true,
  awaitsCloudChange: true,
  ...(args.watched === true
    ? { watch: (directory: string) => ({ roots: [agentsRootOf(directory)] }) }
    : {}),
  load: async ({ sandboxReady }) => {
    const { observed } = args
    observed.loads += 1
    observed.active += 1
    observed.most = Math.max(observed.most, observed.active)
    void sandboxReady?.then(() => {
      observed.sandboxReady = true
    })
    try {
      return await (args.loading?.() ?? Promise.resolve('tools v2'))
    } finally {
      observed.active -= 1
    }
  },
})

const observedOf = (): Observed => ({ loads: 0, active: 0, most: 0, sandboxReady: false })

const wakingRig = (args: {
  tools: PodResource<string>
  wake: Promise<void>
  shared?: Parameters<typeof rig>[0]['shared']
  beforeAppend?: Parameters<typeof rig>[0]['beforeAppend']
}): Rig => {
  const turn = rig({
    resources: [skillsOf([]), args.tools],
    shared: args.shared,
    beforeAppend: args.beforeAppend,
    podReady: false,
    awaitBoundMs: BOUND_MS,
    beforeCall: async () => {
      await args.wake
    },
  })
  turn.events.push(
    snapshotEventOf({
      resource: 'skills',
      fingerprint: `instance-1:0::${DIRECTORY}`,
      value: 'one',
    }),
    snapshotEventOf({
      resource: 'mcp-tools',
      fingerprint: `instance-1:unarmed:v1:${DIRECTORY}`,
      value: 'tools v1',
    }),
  )
  turn.daemon.setVersions({ ...versionsAt('v1'), [ECloudSetting.McpServers]: 'v2' })
  turn.sync.start()
  return turn
}

describe('a changed resource that watches no files, while the sandbox still wakes', () => {
  it('loads before the sandbox answers, so the turn starts with the new value', async () => {
    const wake = gateOf<void>()
    const tools = toolsOf({ observed: observedOf() })
    const turn = wakingRig({ tools, wake: wake.promise })

    await turnStartOf(turn)

    expect(readResource({ ctx: turn.ctx, resource: tools })).toBe('tools v2')

    wake.open()
    await turn.settled()
  })

  it('tells the load when the sandbox has answered', async () => {
    const wake = gateOf<void>()
    const observed = observedOf()
    const loading = gateOf<string>()
    const tools = toolsOf({ observed, loading: () => loading.promise })
    const turn = wakingRig({ tools, wake: wake.promise })
    await turnStartOf(turn)

    expect(observed.loads).toBe(1)
    expect(observed.sandboxReady).toBe(false)

    wake.open()
    await sleep(10)
    expect(observed.sandboxReady).toBe(true)

    loading.open('tools v2')
    await turn.settled()
    expect(readResource({ ctx: turn.ctx, resource: tools })).toBe('tools v2')
  })

  it('runs no second load beside the first, and checks again once the first ends', async () => {
    const wake = gateOf<void>()
    const observed = observedOf()
    const loading = gateOf<string>()
    const tools = toolsOf({ observed, loading: () => loading.promise })
    const turn = wakingRig({ tools, wake: wake.promise })
    await turnStartOf(turn)

    wake.open()
    await sleep(10)
    loading.open('tools v2')
    await turn.settled()

    expect(observed.most).toBe(1)
    expect(observed.loads).toBe(2)
  })

  it('loads again when the sandbox restarted during the early load', async () => {
    const observed = observedOf()
    const held = gateOf<string>()
    const tools = toolsOf({
      observed,
      loading: () => (observed.loads === 2 ? held.promise : Promise.resolve('instance-2')),
    })
    const turn = rig({ resources: [skillsOf([]), tools], awaitBoundMs: BOUND_MS })
    await turn.run()
    turn.daemon.setVersions({ ...versionsAt('v1'), [ECloudSetting.McpServers]: 'v2' })
    await turnStartOf(turn)
    expect(observed.loads).toBe(2)

    turn.daemon.setInstance('instance-2')
    turn.reconnect(true)
    await sleep(10)
    held.open('instance-1')
    await sleep(10)
    await turn.settled()

    expect(observed.most).toBe(1)
    expect(readResource({ ctx: turn.ctx, resource: tools })).toBe('instance-2')
  })

  it('keeps a value of the same version that arrived during the early load', async () => {
    const wake = gateOf<void>()
    const held = gateOf<string>()
    const tools = toolsOf({ observed: observedOf(), loading: () => held.promise })
    const shared: Rig['events'] = []
    const turn = wakingRig({ tools, wake: wake.promise, shared: () => shared })
    await turnStartOf(turn)

    shared.push(
      snapshotEventOf({
        resource: 'mcp-tools',
        fingerprint: `instance-1:unarmed:v2:${DIRECTORY}`,
        value: 'adopted v2',
      }),
    )
    wake.open()
    await sleep(10)
    expect(readResource({ ctx: turn.ctx, resource: tools })).toBe('adopted v2')

    held.open('older v2')
    await sleep(10)
    await turn.settled()
    expect(readResource({ ctx: turn.ctx, resource: tools })).toBe('adopted v2')
  })

  it('keeps a value of the same version whose append is still running when the early load ends', async () => {
    const wake = gateOf<void>()
    const held = gateOf<string>()
    const appending = gateOf<void>()
    const tools = toolsOf({ observed: observedOf(), loading: () => held.promise })
    const adopted = snapshotEventOf({
      resource: 'mcp-tools',
      fingerprint: `instance-1:unarmed:v2:${DIRECTORY}`,
      value: 'adopted v2',
    })
    const turn = wakingRig({
      tools,
      wake: wake.promise,
      shared: () => [adopted],
      beforeAppend: () => appending.promise,
    })
    await turnStartOf(turn)

    wake.open()
    await sleep(10)
    held.open('older v2')
    await sleep(10)
    appending.open()
    await turn.settled()
    await sleep(10)
    expect(readResource({ ctx: turn.ctx, resource: tools })).toBe('adopted v2')
  })

  it('loads again when the setting changed once more during the early load', async () => {
    const wake = gateOf<void>()
    const observed = observedOf()
    const first = gateOf<string>()
    const tools = toolsOf({
      observed,
      loading: () => (observed.loads === 1 ? first.promise : Promise.resolve('tools v3')),
    })
    const turn = wakingRig({ tools, wake: wake.promise })
    await turnStartOf(turn)

    turn.daemon.setVersions({ ...versionsAt('v1'), [ECloudSetting.McpServers]: 'v3' })
    turn.sync.refreshInBackground()
    wake.open()
    await sleep(10)
    first.open('tools v2')
    await sleep(10)
    await turn.settled()

    expect(observed.most).toBe(1)
    expect(observed.loads).toBe(2)
    expect(readResource({ ctx: turn.ctx, resource: tools })).toBe('tools v3')
  })

  it('still loads for a new project directory while an ordinary reload runs', async () => {
    const directories: string[] = []
    const held = gateOf<void>()
    const tools: PodResource<string> = {
      ...toolsOf({ observed: observedOf() }),
      load: async ({ directory }) => {
        directories.push(directory)
        if (directories.length === 2) await held.promise
        return directory
      },
    }
    const turn = rig({ resources: [tools] })
    await turn.run()

    const edited = turn.sync.reloadEdited([ECloudSetting.McpServers])
    await sleep(5)
    await turn.moved('/elsewhere')
    await sleep(5)
    held.open()
    await edited
    await turn.settled()

    expect(directories).toContain('/elsewhere')
  })

  it('still waits for the sandbox when the resource watches files', async () => {
    const wake = gateOf<void>()
    const observed = observedOf()
    const tools = toolsOf({ observed, watched: true })
    const turn = wakingRig({ tools, wake: wake.promise })
    await turnStartOf(turn)

    expect(observed.loads).toBe(0)
    expect(readResource({ ctx: turn.ctx, resource: tools })).toBe('tools v1')

    wake.open()
    await turn.settled()
  })
})
