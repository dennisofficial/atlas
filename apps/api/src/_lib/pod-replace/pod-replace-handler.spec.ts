import { describe, expect, it } from 'bun:test'
import { NotFoundException } from '@nestjs/common'
import { ControlPlane } from '@dltech/atlas-control'
import { InMemoryControlStore } from '@dltech/atlas-control/testing'

import type { JobDispatch, JobsProjectDispatcher } from '../../_core/ports/job-dispatcher'
import { podReplaceHandlerOf } from './pod-replace-handler'

const NOW = '2026-12-08T12:00:00.000Z'

class RecordingDispatcher {
  readonly dispatches: { task: string; payload: unknown; idempotencyKey: string }[] = []

  async dispatch(args: JobDispatch<never>): Promise<{ runId: string }> {
    this.dispatches.push({
      task: args.task.id,
      payload: args.payload,
      idempotencyKey: args.idempotencyKey,
    })
    return { runId: `run-${this.dispatches.length}` }
  }
}

const setup = async (args: { sandboxInstanceId: string | null }) => {
  const plane = new ControlPlane({ store: new InMemoryControlStore({ clock: () => NOW }) })
  await plane.createSession({
    sessionId: 's-1',
    userId: 'user-a',
    projectId: 'proj-a',
    mainThreadId: 't-1',
    sandboxInstanceId: args.sandboxInstanceId,
  })
  const dispatcher = new RecordingDispatcher()
  const handler = podReplaceHandlerOf({
    plane,
    dispatcher: dispatcher as unknown as JobsProjectDispatcher,
  })
  const replace = (sessionId = 's-1') => handler({ plane, sessionId, args: { confirmed: true } })
  return { dispatcher, replace }
}

describe('podReplaceHandlerOf', () => {
  it('dispatches one replace keyed on the linked instance', async () => {
    const { dispatcher, replace } = await setup({ sandboxInstanceId: 'i-old' })

    await replace()

    expect(dispatcher.dispatches).toEqual([
      {
        task: 'pod-replace',
        payload: { podSessionId: 's-1', instanceId: 'i-old' },
        idempotencyKey: 'pod-replace:s-1:i-old',
      },
    ])
  })

  it('dispatches nothing when no instance is linked', async () => {
    const { dispatcher, replace } = await setup({ sandboxInstanceId: null })

    await replace()

    expect(dispatcher.dispatches).toEqual([])
  })

  it('refuses anything but an explicit confirmation', async () => {
    const { replace } = await setup({ sandboxInstanceId: 'i-old' })
    const plane = new ControlPlane({ store: new InMemoryControlStore({ clock: () => NOW }) })
    const handler = podReplaceHandlerOf({
      plane,
      dispatcher: new RecordingDispatcher() as unknown as JobsProjectDispatcher,
    })

    await expect(handler({ plane, sessionId: 's-1', args: {} })).rejects.toThrow()
    await expect(handler({ plane, sessionId: 's-1', args: { confirmed: false } })).rejects.toThrow()
    await expect(replace('missing')).rejects.toBeInstanceOf(NotFoundException)
  })
})
