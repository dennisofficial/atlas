import { describe, expect, it } from 'bun:test'
import { toThreadId } from '@dltech/atlas-core'

import { podControlOf, type PodControlClient } from '../pod-control'

const THREAD = 'thr_holder'
const THREAD_ID = toThreadId(THREAD)
const NONE = '2026-12-03T00:00:00.000Z'

const unused = async (): Promise<never> => {
  throw new Error('this test uses no other control port')
}

const clientOf = (artifacts: PodControlClient['artifacts']): PodControlClient => ({
  artifacts,
  exposePort: unused,
  memory: { list: unused, read: unused, write: unused, edit: unused, remove: unused },
  routines: {
    list: unused,
    get: unused,
    create: unused,
    update: unused,
    remove: unused,
    run: unused,
    folder: unused,
    kpis: { list: unused, define: unused, change: unused, record: unused, remove: unused },
    factory: { read: unused, turnOn: unused, turnOff: unused, change: unused, addJob: unused },
  },
  backlog: {
    list: unused,
    read: unused,
    add: unused,
    update: unused,
    claim: unused,
    release: unused,
    ask: unused,
  },
  subscriptions: { list: unused, subscribe: unused, unsubscribe: unused, end: unused },
  settingsVersions: unused,
  gateway: { apiKey: unused, imageModel: unused },
})

const recordingArtifacts = (): { artifacts: PodControlClient['artifacts']; calls: unknown[] } => {
  const calls: unknown[] = []
  const artifact = { name: 'demo', subdomain: 'abc', url: 'https://abc.byatlas.site' }
  const artifacts: PodControlClient['artifacts'] = {
    list: async (args) => {
      calls.push(args)
      return []
    },
    create: async (args) => {
      calls.push(args)
      return artifact
    },
    beginPublish: async (args) => {
      calls.push(args)
      return { artifactId: 'art_1', version: 1, uploads: [] }
    },
    commitPublish: async (args) => {
      calls.push(args)
      return artifact
    },
    source: async (args) => {
      calls.push(args)
      return []
    },
    delete: async (args) => {
      calls.push(args)
      return artifact
    },
    data: {
      list: async (args) => {
        calls.push(args)
        return []
      },
      get: async (args) => {
        calls.push(args)
        return null
      },
      set: async (args) => {
        calls.push(args)
        return { key: args.key, size: 1, updatedAt: NONE }
      },
      delete: async (args) => {
        calls.push(args)
        return true
      },
    },
  }
  return { artifacts, calls }
}

describe('a keyed artifact call', () => {
  it('sends the thread and a step key for every call that changes an artifact', async () => {
    const { artifacts, calls } = recordingArtifacts()
    const control = podControlOf({
      client: clientOf(artifacts),
      threadId: THREAD_ID,
      step: async (call) => ({ key: `call-1.${call.op}`, replayed: false }),
    })

    await control.artifacts.create({ name: 'demo' })
    await control.artifacts.beginPublish({ name: 'demo', files: [] })
    await control.artifacts.commitPublish({ artifactId: 'art_1', version: 1 })
    await control.artifacts.data.set({ name: 'demo', key: 'k', value: 1 })
    await control.artifacts.data.delete({ name: 'demo', key: 'k' })
    await control.artifacts.delete({ name: 'demo' })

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
      { threadId: THREAD, stepKey: 'call-1.artifacts.delete', name: 'demo' },
    ])
  })

  it('sends no step key for a read, so the read asks the control plane every time', async () => {
    const { artifacts, calls } = recordingArtifacts()
    const control = podControlOf({
      client: clientOf(artifacts),
      threadId: THREAD_ID,
      step: async (call) => ({ key: `call-1.${call.op}`, replayed: false }),
    })

    await control.artifacts.list()
    await control.artifacts.source({ name: 'demo' })
    await control.artifacts.data.list({ name: 'demo' })
    await control.artifacts.data.get({ name: 'demo', key: 'k' })

    expect(calls).toEqual([
      { threadId: THREAD },
      { threadId: THREAD, name: 'demo' },
      { threadId: THREAD, name: 'demo' },
      { threadId: THREAD, name: 'demo', key: 'k' },
    ])
  })

  it('sends no step key when the holder records no steps', async () => {
    const { artifacts, calls } = recordingArtifacts()
    const control = podControlOf({ client: clientOf(artifacts), threadId: THREAD_ID })

    await control.artifacts.create({ name: 'demo' })

    expect(calls).toEqual([{ threadId: THREAD, name: 'demo' }])
  })

  it('rejects with the documented message when the session has no client', async () => {
    const control = podControlOf({ client: undefined, threadId: THREAD_ID })

    await expect(control.artifacts.create({ name: 'demo' })).rejects.toThrow(
      'this session cannot reach the control plane',
    )
  })
})
