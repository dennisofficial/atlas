import { describe, expect, it } from 'bun:test'

import { EJobKind, toThreadId } from '@dltech/atlas-core'

import { podControlOf, type PodControlClient } from '../pod-control'
import type { HostStepPort } from '../record/host-step'

const threadId = toThreadId('t1')

const recordingClient = () => {
  const calls: { op: string; input: object }[] = []
  const answer = (op: string) => async (input: object) => {
    calls.push({ op, input })
    return {} as never
  }
  const factory: PodControlClient['routines']['factory'] = {
    read: answer('read'),
    turnOn: answer('turnOn'),
    turnOff: answer('turnOff'),
    change: answer('change'),
    addJob: answer('addJob'),
  }
  return { client: { routines: { factory } } as unknown as PodControlClient, calls }
}

const factoryOf = (client: PodControlClient | undefined, step?: HostStepPort) =>
  podControlOf({ client, threadId, step }).routines.factory

describe('the factory of a pod', () => {
  it('sends each call with the thread that asks', async () => {
    const { client, calls } = recordingClient()
    const factory = factoryOf(client)

    await factory.read()
    await factory.turnOn({ timezone: 'Europe/London', jobs: [] })
    await factory.turnOff()
    await factory.change({ openWorkLimit: 2 })
    await factory.addJob({ timezone: 'Europe/London', kind: EJobKind.Docs })

    expect(calls).toEqual([
      { op: 'read', input: { threadId } },
      { op: 'turnOn', input: { threadId, timezone: 'Europe/London', jobs: [] } },
      { op: 'turnOff', input: { threadId } },
      { op: 'change', input: { threadId, openWorkLimit: 2 } },
      { op: 'addJob', input: { threadId, timezone: 'Europe/London', kind: EJobKind.Docs } },
    ])
  })

  it('gives each write the key of its step', async () => {
    const { client, calls } = recordingClient()
    const factory = factoryOf(client, async ({ op }) => ({ key: `call-1.${op}` }) as never)

    await factory.turnOn({ timezone: 'UTC' })
    await factory.turnOff()
    await factory.change({ openWorkLimit: 2 })
    await factory.addJob({ timezone: 'UTC', kind: EJobKind.Docs })

    expect(calls.map((call) => (call.input as { stepKey?: string }).stepKey)).toEqual([
      'call-1.factory.turnOn',
      'call-1.factory.turnOff',
      'call-1.factory.change',
      'call-1.factory.addJob',
    ])
  })

  it('says when there is no control plane', async () => {
    await expect(factoryOf(undefined).read()).rejects.toThrow('cannot reach the control plane')
  })
})
