import { describe, expect, it } from 'bun:test'

import type { CommandContext } from '@dltech/atlas-commands'
import { EEffort } from '@dltech/atlas-core'
import type { PodCrew } from '@dltech/atlas-plugin-sdk'

import { agentModelSet, agentModelSetArgs, REFUSAL_NO_SUCH_AGENT } from '../../core/commands'
import { crewPod } from '..'
import { fakeCrew, rig } from './crew-tools-rig'

const PICK = { agentId: 'a1', model: 'anthropic/claude-haiku-4-5', effort: EEffort.Low }

const run = async (args: { crew: PodCrew; input: unknown }) => {
  const appended: unknown[] = []
  const { ctx } = rig(args.crew)
  const handler = crewPod.commands?.(ctx).get(agentModelSet.inboxKind)
  if (handler === undefined) throw new Error('the crew pod serves no agent-model-set')
  const context: CommandContext<unknown> = {
    args: args.input,
    sessionId: 's1',
    inboxId: 7,
    visibleEvents: () => [],
    logEvents: () => [],
    visibility: () => ({ spans: [] }),
    runningChildren: () => 1,
    runningAgents: () => [],
    append: async (drafts) => {
      appended.push(...drafts)
    },
    log: () => undefined,
  }
  return { result: await handler(context), appended }
}

describe('the agent-model-set pod command', () => {
  it('hands the crew the picked model and records one applied outcome', async () => {
    const { port, calls } = fakeCrew()
    const { result, appended } = await run({ crew: port, input: PICK })
    expect(result).toEqual({ kind: 'done' })
    expect(calls).toEqual([
      {
        method: 'setModel',
        args: {
          agentId: 'a1',
          choice: {
            ref: { providerId: 'anthropic', modelId: 'claude-haiku-4-5' },
            effort: EEffort.Low,
            fast: false,
          },
        },
      },
    ])
    expect(appended).toEqual([{ type: 'command-applied', inboxId: 7, name: 'agent-model-set' }])
  })

  it('refuses an agent the crew does not know, and records no outcome', async () => {
    const crew: PodCrew = { ...fakeCrew().port, setModel: async () => false }
    const { result, appended } = await run({ crew, input: PICK })
    expect(result).toEqual({ kind: 'refused', reason: REFUSAL_NO_SUCH_AGENT })
    expect(appended).toEqual([])
  })

  it('takes only a provider/model reference and a known effort', () => {
    expect(agentModelSetArgs.safeParse(PICK).success).toBe(true)
    expect(agentModelSetArgs.safeParse({ ...PICK, model: 'haiku' }).success).toBe(false)
    expect(agentModelSetArgs.safeParse({ ...PICK, effort: 'huge' }).success).toBe(false)
  })

  it('applies between two steps of a running main turn', () => {
    expect(agentModelSet.spec.atStepBoundary).toBe(true)
  })
})
