import { readResource, type PodResource } from '@dltech/atlas-plugin-sdk'
import { describe, expect, it } from 'bun:test'
import { z } from 'zod'

import { ReadyTimeoutError } from '../../calls/errors'
import { DIRECTORY, agentsRootOf, rig, skillsOf } from './plugin-resources-rig'

const daemonResourceOf = (args: { name: string; loads: string[] }): PodResource<string> => ({
  name: args.name,
  schema: z.string(),
  watch: () => ({ roots: [agentsRootOf(DIRECTORY)] }),
  load: async ({ ctx }) => {
    args.loads.push(args.name)
    await ctx.call({ op: 'watch.status', watchIds: [] })
    return `${args.name} value`
  },
})

describe('a refresh against a sandbox that never answers', () => {
  it('stops issuing pod calls after the first round of ready failures', async () => {
    const arrivals: string[] = []
    const bothArrived = Promise.withResolvers<void>()
    const loads: string[] = []
    const turn = rig({
      resources: [
        skillsOf(loads),
        daemonResourceOf({ name: 'instructions', loads }),
        daemonResourceOf({ name: 'notes', loads }),
      ],
      beforeCall: async (op) => {
        arrivals.push(op.op)
        if (arrivals.length === 2) bothArrived.resolve()
        await bothArrived.promise
        throw new ReadyTimeoutError(60_000)
      },
    })

    await turn.run()

    expect([...arrivals].sort()).toEqual(['watch.start', 'watch.status'])
    expect(loads).toEqual([])
  })

  it('leaves the resources unloaded and retries at the end of the turn', async () => {
    let failure: ReadyTimeoutError | undefined = new ReadyTimeoutError(60_000)
    const loads: string[] = []
    const instructions = daemonResourceOf({ name: 'instructions', loads })
    const turn = rig({
      resources: [instructions],
      beforeCall: async () => {
        if (failure !== undefined) throw failure
      },
    })

    await turn.run()
    expect(loads).toEqual([])
    expect(readResource({ ctx: turn.ctx, resource: instructions })).toBeUndefined()

    failure = undefined
    await turn.closed()

    expect(loads).toEqual(['instructions'])
    expect(readResource({ ctx: turn.ctx, resource: instructions })).toBe('instructions value')
  })

  it('still loads when the watch arm fails for a reason other than readiness', async () => {
    const loads: string[] = []
    const instructions = daemonResourceOf({ name: 'instructions', loads })
    const turn = rig({
      resources: [instructions],
      beforeCall: async (op) => {
        if (op.op !== 'watch.start') return
        throw new Error('the daemon refused the watch')
      },
    })

    await turn.run()

    expect(loads).toEqual(['instructions'])
    expect(readResource({ ctx: turn.ctx, resource: instructions })).toBe('instructions value')
  })
})
