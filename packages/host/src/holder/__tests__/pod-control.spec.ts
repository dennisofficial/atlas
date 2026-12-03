import { describe, expect, it, vi } from 'bun:test'
import {
  EToolEffect,
  toThreadId,
  ToolDefinition,
  type ToolInvocation,
  type ToolOutcome,
} from '@dltech/atlas-core'
import {
  ECloudSetting,
  composePlugins,
  definePlugin,
  EMPTY_CONTROL,
  EMPTY_POD,
  type MemorySummary,
  type PluginPodContext,
} from '@dltech/atlas-plugin-sdk'
import { z } from 'zod'
import { podControlOf, type PodControlClient } from '../pod-control'
import { makeRig, seedSession, THREAD, THREAD_ID } from './holder-rig'

const portArgs = z.strictObject({ port: z.number().int().min(1).max(65_535) })

class ExposePortProbe extends ToolDefinition {
  readonly name = 'expose_port_probe'
  readonly description = 'expose a port through the control plane'
  readonly effect = EToolEffect.Write
  readonly inputSchema = portArgs

  constructor(private readonly ctx: PluginPodContext) {
    super()
  }

  async invoke(args: ToolInvocation): Promise<ToolOutcome> {
    const { port } = portArgs.parse(args.input)
    const reply = await this.ctx.control.exposePort({ port })
    return { ok: true, output: reply.url, modelText: reply.url }
  }
}

const toolResultsOf = async (
  rig: Awaited<ReturnType<typeof makeRig>>,
): Promise<
  Awaited<ReturnType<typeof rig.plane.readEvents>>['events'] extends readonly (infer T)[]
    ? readonly Extract<T, { type: 'tool-result' }>[]
    : never
> => {
  const page = await rig.plane.readEvents({
    threadId: THREAD_ID,
    afterSeq: 0,
    limit: 500,
    visible: false,
  })
  return page.events.flatMap((event) => (event.type === 'tool-result' ? [event] : []))
}

const probePlugin = definePlugin({
  name: 'expose-probe',
  events: [],
  views: [],
  commands: [],
  pod: { ...EMPTY_POD, tools: (ctx) => [new ExposePortProbe(ctx)] },
  control: EMPTY_CONTROL,
  client: { hooks: [] },
  transport: 'none',
})

const routinesStub: PodControlClient['routines'] = {
  list: async () => {
    throw new Error('this test lists no routines')
  },
  get: async () => {
    throw new Error('this test reads no routine')
  },
  create: async () => {
    throw new Error('this test creates no routine')
  },
  update: async () => {
    throw new Error('this test updates no routine')
  },
  remove: async () => {
    throw new Error('this test removes no routine')
  },
  run: async () => {
    throw new Error('this test runs no routine')
  },
}

const memoryStub: PodControlClient['memory'] = {
  list: async () => ({ project: null, group: null, memories: [] }),
  read: async () => null,
  write: async () => {
    throw new Error('this test writes no memory')
  },
  edit: async () => {
    throw new Error('this test edits no memory')
  },
  remove: async () => false,
}

const subscriptionsStub: PodControlClient['subscriptions'] = {
  list: async () => {
    throw new Error('this test lists no subscription')
  },
  subscribe: async () => {
    throw new Error('this test subscribes to nothing')
  },
  unsubscribe: async () => {
    throw new Error('this test ends no subscription')
  },
  end: async () => {
    throw new Error('this test ends no subscription')
  },
}

const artifactsStub: PodControlClient['artifacts'] = {
  list: async () => [],
  create: async () => {
    throw new Error('this test creates no artifact')
  },
  beginPublish: async () => {
    throw new Error('this test publishes no artifact')
  },
  commitPublish: async () => {
    throw new Error('this test commits no artifact')
  },
  source: async () => {
    throw new Error('this test exports no artifact source')
  },
  data: {
    list: async () => [],
    get: async () => null,
    set: async () => {
      throw new Error('this test writes no artifact data')
    },
    delete: async () => false,
  },
}

const versionsStub = async (): Promise<Readonly<Record<ECloudSetting, string>>> => ({
  [ECloudSetting.McpServers]: 'unversioned',
  [ECloudSetting.Skills]: 'unversioned',
  [ECloudSetting.PersonalInstructions]: 'unversioned',
  [ECloudSetting.Files]: 'unversioned',
  [ECloudSetting.Signing]: 'unversioned',
})

const recordingClient = (): PodControlClient & { calls: { threadId: string; port: number }[] } => {
  const calls: { threadId: string; port: number }[] = []
  return {
    calls,
    artifacts: artifactsStub,
    exposePort: async (args) => {
      calls.push({ threadId: args.threadId, port: args.port })
      return { url: `https://${args.port}-abc.byatlas.dev`, tunnelToken: 'tunnel-token' }
    },
    memory: memoryStub,
    routines: routinesStub,
    subscriptions: subscriptionsStub,
    settingsVersions: versionsStub,
    gateway: { apiKey: async () => undefined, imageModel: async () => undefined },
  }
}

describe('podControlOf', () => {
  it('calls the client for the holder thread, not a thread of the caller naming', async () => {
    const client = recordingClient()
    const control = podControlOf({ client, threadId: THREAD_ID })
    const reply = await control.exposePort({ port: 4317 })
    expect(reply).toEqual({ url: 'https://4317-abc.byatlas.dev', tunnelToken: 'tunnel-token' })
    expect(client.calls).toEqual([{ threadId: THREAD, port: 4317 }])
  })

  it('rejects with the documented message when the session has no client', async () => {
    const control = podControlOf({ client: undefined, threadId: THREAD_ID })
    await expect(control.exposePort({ port: 4317 })).rejects.toThrow(
      'this session cannot reach the control plane',
    )
  })

  it('wraps a client rejection with the port', async () => {
    const control = podControlOf({
      client: {
        artifacts: artifactsStub,
        memory: memoryStub,
        routines: routinesStub,
        subscriptions: subscriptionsStub,
        settingsVersions: versionsStub,
        gateway: { apiKey: async () => undefined, imageModel: async () => undefined },
        exposePort: async () => {
          throw new Error('the control plane said no')
        },
      },
      threadId: THREAD_ID,
    })
    await expect(control.exposePort({ port: 4317 })).rejects.toThrow(
      'could not expose port 4317: the control plane said no',
    )
  })
})

describe('a plugin tool reaching ctx.control', () => {
  it('gets the client answer for its own thread', async () => {
    const client = recordingClient()
    const rig = await makeRig({
      script: [
        { calls: [{ callId: 'c1', name: 'expose_port_probe', input: { port: 4317 } }] },
        { text: 'done' },
      ],
      plugins: composePlugins([probePlugin]),
      control: client,
    })
    await seedSession(rig)
    await rig.holder.start()
    await rig.post('expose it')
    await rig.flush()
    expect(client.calls).toEqual([{ threadId: THREAD, port: 4317 }])
    const results = await toolResultsOf(rig)
    expect(results).toHaveLength(1)
    expect(results[0]?.output).toBe('https://4317-abc.byatlas.dev')
  })

  it('fails the tool rather than the session when the control plane answers with an error', async () => {
    const rig = await makeRig({
      script: [
        { calls: [{ callId: 'c1', name: 'expose_port_probe', input: { port: 4317 } }] },
        { text: 'done' },
      ],
      plugins: composePlugins([probePlugin]),
      control: {
        artifacts: artifactsStub,
        memory: memoryStub,
        routines: routinesStub,
        subscriptions: subscriptionsStub,
        settingsVersions: versionsStub,
        gateway: { apiKey: async () => undefined, imageModel: async () => undefined },
        exposePort: async () => {
          throw new Error('the control plane rejected the call (500): boom')
        },
      },
    })
    await seedSession(rig)
    await rig.holder.start()
    await rig.post('expose it')
    await rig.flush()
    const results = await toolResultsOf(rig)
    expect(results).toHaveLength(1)
    expect(results[0]?.error?.message).toContain('could not expose port 4317')
  })
})

describe('podControlOf subscriptions', () => {
  const subscription = {
    id: 'sub_1',
    threadId: THREAD,
    provider: 'github.pull-request',
    target: { repo: 'github.com/acme/atlas', number: 7 },
    label: 'acme/atlas#7',
    events: [],
    createdBy: 'agent',
    createdAt: '2026-11-22T00:00:00.000Z',
  }

  it('calls the client for the holder thread', async () => {
    const seen: string[] = []
    const client: PodControlClient = {
      artifacts: artifactsStub,
      memory: memoryStub,
      routines: routinesStub,
      settingsVersions: versionsStub,
      gateway: { apiKey: async () => undefined, imageModel: async () => undefined },
      exposePort: async () => ({ url: 'u', tunnelToken: 't' }),
      subscriptions: {
        list: async (args) => {
          seen.push(`list:${args.threadId}`)
          return [subscription]
        },
        subscribe: async (args) => {
          seen.push(`subscribe:${args.threadId}:${args.lease.repo}`)
          return { subscription, existed: false, updated: false }
        },
        unsubscribe: async (args) => {
          seen.push(`unsubscribe:${args.threadId}:${args.subscriptionId}`)
          return { ended: true }
        },
        end: async (args) => {
          seen.push(`end:${args.threadId}:${args.reason}`)
          return { ended: true }
        },
      },
    }
    const control = podControlOf({ client, threadId: THREAD_ID })
    await expect(control.subscriptions.list()).resolves.toHaveLength(1)
    const subscribed = await control.subscriptions.subscribe({
      provider: 'github.pull-request',
      target: { repo: 'github.com/acme/atlas', number: 7 },
      label: 'acme/atlas#7',
      events: [],
      lease: { repo: 'github.com/acme/atlas', subject: { kind: 'pull-request', number: 7 } },
    })
    expect(subscribed.existed).toBe(false)
    await expect(control.subscriptions.unsubscribe({ subscriptionId: 'sub_1' })).resolves.toEqual({
      ended: true,
    })
    expect(seen).toEqual([
      `list:${THREAD}`,
      `subscribe:${THREAD}:github.com/acme/atlas`,
      `unsubscribe:${THREAD}:sub_1`,
    ])
  })

  it('rejects with the documented message when the session has no client', async () => {
    const control = podControlOf({ client: undefined, threadId: THREAD_ID })
    await expect(control.subscriptions.list()).rejects.toThrow(
      'this session cannot reach the control plane',
    )
  })
})

describe('podControlOf wiring', () => {
  it('does not read a thread id from the tool input', async () => {
    const client = {
      artifacts: artifactsStub,
      memory: memoryStub,
      routines: routinesStub,
      subscriptions: subscriptionsStub,
      settingsVersions: versionsStub,
      gateway: { apiKey: async () => undefined, imageModel: async () => undefined },
      exposePort: vi.fn(async () => ({ url: 'u', tunnelToken: 't' })),
    }
    const control = podControlOf({ client, threadId: toThreadId('thr_holder') })
    await control.exposePort({ port: 1 })
    expect(client.exposePort).toHaveBeenCalledWith({ threadId: 'thr_holder', port: 1 })
  })
})

describe('a keyed host effect', () => {
  const routine = {
    routineId: 'rt_1',
    projectId: 'prj_1',
    name: 'standup',
    prompt: 'post the standup',
    cron: '0 9 * * 1-5',
    timezone: 'Europe/London',
    enabled: true,
    model: null,
    effort: null,
    fast: null,
    nextRunAt: '2026-11-27T09:00:00.000Z',
    lastRunAt: null,
    lastSessionId: null,
    createdAt: '2026-11-26T09:00:00.000Z',
    updatedAt: '2026-11-26T09:00:00.000Z',
  }
  const summary: MemorySummary = {
    scope: 'global',
    project: null,
    groupId: null,
    name: 'deflate',
    description: 'about deflate',
    type: 'reference',
    revision: 2,
    updatedAt: '2026-11-26T09:00:00.000Z',
  }

  it('hands the step key the port recorded to the routine create', async () => {
    const calls: unknown[] = []
    const steps: unknown[] = []
    const client: PodControlClient = {
      ...recordingClient(),
      routines: {
        ...routinesStub,
        create: async (args) => {
          calls.push(args)
          return routine
        },
      },
    }
    const control = podControlOf({
      client,
      threadId: THREAD_ID,
      step: async (call) => {
        steps.push(call)
        return { key: `call-1.${call.op}`, replayed: false }
      },
    })

    await control.routines.create({
      name: 'standup',
      prompt: 'post the standup',
      cron: '0 9 * * 1-5',
      timezone: 'Europe/London',
    })

    expect(steps).toEqual([
      {
        op: 'routines.create',
        input: {
          name: 'standup',
          prompt: 'post the standup',
          cron: '0 9 * * 1-5',
          timezone: 'Europe/London',
        },
      },
    ])
    expect(calls).toEqual([
      {
        threadId: THREAD,
        stepKey: 'call-1.routines.create',
        name: 'standup',
        prompt: 'post the standup',
        cron: '0 9 * * 1-5',
        timezone: 'Europe/London',
      },
    ])
  })

  it('hands the step key to a memory edit', async () => {
    const calls: unknown[] = []
    const client: PodControlClient = {
      ...recordingClient(),
      memory: {
        ...memoryStub,
        edit: async (args) => {
          calls.push(args)
          return summary
        },
      },
    }
    const control = podControlOf({
      client,
      threadId: THREAD_ID,
      step: async (call) => ({ key: `call-1.${call.op}`, replayed: false }),
    })

    await control.memory.edit({
      scope: 'global',
      name: 'deflate',
      old: 'a',
      new: 'b',
      revision: 1,
    })

    expect(calls).toEqual([
      {
        threadId: THREAD,
        stepKey: 'call-1.memory.edit',
        scope: 'global',
        name: 'deflate',
        old: 'a',
        new: 'b',
        revision: 1,
      },
    ])
  })

  it('sends no step key when the holder records no steps', async () => {
    const calls: unknown[] = []
    const client: PodControlClient = {
      ...recordingClient(),
      routines: {
        ...routinesStub,
        remove: async (args) => {
          calls.push(args)
          return { removed: true }
        },
      },
    }
    const control = podControlOf({ client, threadId: THREAD_ID })

    await control.routines.remove({ routineId: 'rt_1' })

    expect(calls).toEqual([{ threadId: THREAD, routineId: 'rt_1' }])
  })

  it('sends the thread and a step key for every keyed artifact call', async () => {
    const calls: unknown[] = []
    const client: PodControlClient = {
      ...recordingClient(),
      artifacts: {
        ...artifactsStub,
        create: async (args) => {
          calls.push(args)
          return { name: 'demo', subdomain: 'abc', url: 'https://abc.byatlas.site' }
        },
        beginPublish: async (args) => {
          calls.push(args)
          return { artifactId: 'art_1', version: 1, uploads: [] }
        },
        commitPublish: async (args) => {
          calls.push(args)
          return { name: 'demo', subdomain: 'abc', url: 'https://abc.byatlas.site' }
        },
        data: {
          ...artifactsStub.data,
          set: async (args) => {
            calls.push(args)
            return { key: args.key, size: 1, updatedAt: '2026-12-03T00:00:00.000Z' }
          },
          delete: async (args) => {
            calls.push(args)
            return true
          },
        },
      },
    }
    const control = podControlOf({
      client,
      threadId: THREAD_ID,
      step: async (call) => ({ key: `call-1.${call.op}`, replayed: false }),
    })

    await control.artifacts.create({ name: 'demo' })
    await control.artifacts.beginPublish({ name: 'demo', files: [] })
    await control.artifacts.commitPublish({ artifactId: 'art_1', version: 1 })
    await control.artifacts.data.set({ name: 'demo', key: 'k', value: 1 })
    await control.artifacts.data.delete({ name: 'demo', key: 'k' })

    expect(calls).toEqual([
      { threadId: THREAD, stepKey: 'call-1.artifacts.create', name: 'demo' },
      { threadId: THREAD, stepKey: 'call-1.artifacts.beginPublish', name: 'demo', files: [] },
      {
        threadId: THREAD,
        stepKey: 'call-1.artifacts.commitPublish',
        commit: { artifactId: 'art_1', version: 1 },
      },
      { threadId: THREAD, stepKey: 'call-1.artifacts.data.set', name: 'demo', key: 'k', value: 1 },
      { threadId: THREAD, stepKey: 'call-1.artifacts.data.delete', name: 'demo', key: 'k' },
    ])
  })
})
