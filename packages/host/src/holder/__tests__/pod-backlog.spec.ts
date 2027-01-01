import { describe, expect, it } from 'bun:test'

import { podControlOf, type PodControlClient } from '../pod-control'
import { THREAD, THREAD_ID } from './holder-rig'

const recording = () => {
  const calls: unknown[] = []
  const record = (action: string) => async (args: object) => {
    calls.push({ action, ...args })
    return undefined as never
  }
  const backlog: PodControlClient['backlog'] = {
    list: record('list'),
    read: record('read'),
    add: record('add'),
    update: record('update'),
    claim: record('claim'),
    release: record('release'),
    ask: record('ask'),
  }
  return { calls, client: { backlog } as PodControlClient }
}

const question = {
  number: 1,
  question: 'Delete it?',
  options: ['Yes', 'No'],
  recommended: 'Yes',
  why: 'unused',
}

describe('podControlOf backlog', () => {
  it('names every write with a step key, and no read', async () => {
    const { calls, client } = recording()
    const steps: string[] = []
    const control = podControlOf({
      client,
      threadId: THREAD_ID,
      step: async (call) => {
        steps.push(call.op)
        return { key: `call-1.${call.op}`, replayed: false }
      },
    })

    await control.backlog.list({ query: 'retry' })
    await control.backlog.read({ number: 1 })
    await control.backlog.add({ title: 'a', problem: 'b' })
    await control.backlog.update({ number: 1, title: 'c' })
    await control.backlog.claim({ number: 1, area: ['src'] })
    await control.backlog.release({ number: 1, note: 'later' })
    await control.backlog.ask(question)

    expect(steps).toEqual([
      'backlog.add',
      'backlog.update',
      'backlog.claim',
      'backlog.release',
      'backlog.ask',
    ])
    expect(calls).toEqual([
      { action: 'list', threadId: THREAD, query: 'retry' },
      { action: 'read', threadId: THREAD, number: 1 },
      { action: 'add', threadId: THREAD, stepKey: 'call-1.backlog.add', title: 'a', problem: 'b' },
      {
        action: 'update',
        threadId: THREAD,
        stepKey: 'call-1.backlog.update',
        number: 1,
        title: 'c',
      },
      {
        action: 'claim',
        threadId: THREAD,
        stepKey: 'call-1.backlog.claim',
        number: 1,
        area: ['src'],
      },
      {
        action: 'release',
        threadId: THREAD,
        stepKey: 'call-1.backlog.release',
        number: 1,
        note: 'later',
      },
      { action: 'ask', threadId: THREAD, stepKey: 'call-1.backlog.ask', ...question },
    ])
  })

  it('sends no step key when the holder records no steps', async () => {
    const { calls, client } = recording()
    const control = podControlOf({ client, threadId: THREAD_ID })

    await control.backlog.release({ number: 2 })

    expect(calls).toEqual([{ action: 'release', threadId: THREAD, number: 2 }])
  })

  it('rejects with the documented message when the session has no client', async () => {
    const control = podControlOf({ client: undefined, threadId: THREAD_ID })

    await expect(control.backlog.list({})).rejects.toThrow(
      'this session cannot reach the control plane',
    )
    await expect(control.backlog.claim({ number: 1, area: ['src'] })).rejects.toThrow(
      'this session cannot reach the control plane',
    )
  })
})
