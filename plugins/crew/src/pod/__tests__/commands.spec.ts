import { describe, expect, it } from 'bun:test'

import type { CommandContext } from '@dltech/atlas-commands'
import { EAgentStatus, EKilledBy, EResumeOutcome } from '@dltech/atlas-core'
import type { PodCrew, SubagentSnapshot } from '@dltech/atlas-plugin-sdk'

import { EAgentAction, REFUSAL_AGENT_TEXT, REFUSAL_NO_SUCH_AGENT } from '../../core/commands'
import { agentHandlerOf } from '../commands'
import { fakeCrew, rig, snapshotOf } from './crew-tools-rig'

const contextOf = (args: unknown): CommandContext<unknown> => ({
  args,
  sessionId: 's1',
  inboxId: 7,
  visibleEvents: () => [],
  logEvents: () => [],
  visibility: () => ({ spans: [] }),
  runningChildren: () => 1,
  runningAgents: () => [],
  append: async () => undefined,
  log: () => undefined,
})

const callOf = async (args: { crew: PodCrew; input: unknown }) => {
  const { ctx } = rig(args.crew)
  return await agentHandlerOf(ctx)(contextOf(args.input))
}

const sayingCrew = (answer: Awaited<ReturnType<PodCrew['say']>>): PodCrew => ({
  ...fakeCrew().port,
  say: async () => answer,
})

describe('the agent pod command', () => {
  it('says the text to the named sub-agent', async () => {
    const { port, calls } = fakeCrew()
    const result = await callOf({
      crew: port,
      input: { action: EAgentAction.Say, agentId: 'a1', text: 'take the parser' },
    })
    expect(result).toEqual({ kind: 'done' })
    expect(calls).toEqual([
      {
        method: 'say',
        args: { agentId: 'a1', text: 'take the parser', clientId: 'agent-say:7' },
      },
    ])
  })

  it('says it under the id the client minted, so the client finds its own message again', async () => {
    const { port, calls } = fakeCrew()
    await callOf({
      crew: port,
      input: { action: EAgentAction.Say, agentId: 'a1', text: 'hi', clientId: 'client-1' },
    })
    expect(calls).toEqual([
      { method: 'say', args: { agentId: 'a1', text: 'hi', clientId: 'client-1' } },
    ])
  })

  it('refuses say when the crew knows no such child', async () => {
    const result = await callOf({
      crew: sayingCrew(undefined),
      input: { action: EAgentAction.Say, agentId: 'ghost', text: 'hello' },
    })
    expect(result).toEqual({ kind: 'refused', reason: REFUSAL_NO_SUCH_AGENT })
  })

  it('stops the named sub-agent as the operator, not as the model', async () => {
    const { port, calls } = fakeCrew()
    const result = await callOf({ crew: port, input: { action: EAgentAction.Stop, agentId: 'a1' } })
    expect(result).toEqual({ kind: 'done' })
    expect(calls).toEqual([{ method: 'stop', args: { agentId: 'a1', by: EKilledBy.User } }])
  })

  it('treats a child that had already ended as done', async () => {
    const ended: SubagentSnapshot = snapshotOf({ status: EAgentStatus.Stopped })
    const crew: PodCrew = { ...fakeCrew().port, stop: async () => ended }
    expect(await callOf({ crew, input: { action: EAgentAction.Stop, agentId: 'a1' } })).toEqual({
      kind: 'done',
    })
  })

  it('refuses stop with the sentence the crew throws, as the no-such-agent refusal', async () => {
    const crew: PodCrew = {
      ...fakeCrew().port,
      stop: async () => {
        throw new Error('no sub-agent a1 in this session')
      },
    }
    expect(await callOf({ crew, input: { action: EAgentAction.Stop, agentId: 'a1' } })).toEqual({
      kind: 'refused',
      reason: REFUSAL_NO_SUCH_AGENT,
    })
  })

  it('refuses say with no text', async () => {
    const { port, calls } = fakeCrew()
    const result = await callOf({ crew: port, input: { action: EAgentAction.Say, agentId: 'a1' } })
    expect(result).toEqual({ kind: 'refused', reason: REFUSAL_AGENT_TEXT })
    expect(calls).toEqual([])
  })

  it('refuses arguments that do not parse', async () => {
    const result = await callOf({
      crew: fakeCrew().port,
      input: { action: 'delete', agentId: 'a1' },
    })
    expect(result.kind).toBe('refused')
  })

  it('never resumes a child: resume is its own feature', async () => {
    const result = await callOf({
      crew: fakeCrew().port,
      input: { action: 'resume', agentId: 'a1' },
    })
    expect(result.kind).toBe('refused')
    expect(await fakeCrew().port.resume({ agentId: 'a1' })).toBe(EResumeOutcome.Resumed)
  })
})

const appendedOf = async (args: { crew: PodCrew; input: unknown }): Promise<readonly unknown[]> => {
  const appended: unknown[] = []
  const { ctx } = rig(args.crew)
  await agentHandlerOf(ctx)({
    ...contextOf(args.input),
    append: async (drafts) => {
      appended.push(...drafts)
    },
  })
  return appended
}

describe('the outcome the agent pod command records', () => {
  it('records one applied outcome naming the inbox it answers, for a say', async () => {
    expect(
      await appendedOf({
        crew: fakeCrew().port,
        input: { action: EAgentAction.Say, agentId: 'a1', text: 'hi' },
      }),
    ).toEqual([{ type: 'command-applied', inboxId: 7, name: 'agent' }])
  })

  it('records the same outcome for a stop', async () => {
    expect(
      await appendedOf({
        crew: fakeCrew().port,
        input: { action: EAgentAction.Stop, agentId: 'a1' },
      }),
    ).toEqual([{ type: 'command-applied', inboxId: 7, name: 'agent' }])
  })

  it('records no outcome when the crew knows no such child', async () => {
    expect(
      await appendedOf({
        crew: { ...fakeCrew().port, say: async () => undefined },
        input: { action: EAgentAction.Say, agentId: 'ghost', text: 'hi' },
      }),
    ).toEqual([])
  })
})
