import { describe, expect, test } from 'bun:test'

import { ETurnStatus } from '@dltech/atlas-agent'

import { agentApprovalToken, agentInputToken } from '../workflow/tokens'
import type { WorkflowTurn } from '../workflow/types'
import { approvalOf } from '../workflow/workflow'

import { completed, drive, paused } from './workflow-fixture'

describe('driveAgentWorkflow', () => {
  test('parks on the approval hook and runs the answered turn', async () => {
    const { result, ports } = drive({
      turns: [paused('c1'), completed('done')],
      approvals: [{ approved: true }],
    })

    expect(await result).toEqual({
      status: ETurnStatus.Completed,
      text: 'done',
      turns: [paused('c1'), completed('done')],
    })
    expect(ports.approvalTokens).toEqual([
      agentApprovalToken({ threadId: 'thread-1', callId: 'c1' }),
    ])
    expect(ports.jobs).toHaveLength(2)
    expect(ports.jobs[0]?.answer).toBeUndefined()
    expect(ports.jobs[1]?.answer).toEqual({ callId: 'c1', approved: true })
  })

  test('a denial still resumes the turn with the answer', async () => {
    const { result, ports } = drive({
      turns: [paused('c2'), completed('stopped')],
      approvals: [{ approved: false }],
    })

    await result
    expect(ports.jobs[1]?.answer).toEqual({ callId: 'c2', approved: false })
  })

  test('waits on the input hook when waitForInput is on', async () => {
    const { result, ports } = drive({
      waitForInput: true,
      turns: [completed('first'), { status: ETurnStatus.Idle }],
      wakes: 1,
    })

    const driven = await result
    expect(driven.status).toBe(ETurnStatus.Idle)
    expect(driven.turns).toHaveLength(2)
    expect(ports.inputTokens).toEqual([agentInputToken('thread-1')])
    expect(ports.jobs[1]?.input).toBeUndefined()
  })

  test('names every turn step from the run id and its index', async () => {
    const { result, ports } = drive({
      runId: 'run-9',
      turns: [paused('c1'), completed('done')],
      approvals: [{ approved: true }],
    })

    await result
    expect(ports.jobs.map((job) => job.jobId)).toEqual(['run-9:0', 'run-9:1'])
  })

  test('returns a failed turn without waiting for a hook', async () => {
    const failed: WorkflowTurn = { status: ETurnStatus.Failed, message: 'provider down' }
    const { result, ports } = drive({ turns: [failed] })

    expect(await result).toEqual({ status: ETurnStatus.Failed, turns: [failed] })
    expect(ports.approvalTokens).toEqual([])
  })

  test('stops with the turn count it was given', async () => {
    const { result } = drive({
      maxTurns: 1,
      turns: [paused('c1'), completed('never')],
      approvals: [{ approved: true }],
    })

    await expect(result).rejects.toThrow('reached maxTurns (1)')
  })
})

describe('workflow tokens', () => {
  test('name the thread and the call so a route handler can rebuild them', () => {
    expect(agentApprovalToken({ threadId: 'pr-1', callId: 'c1' })).toBe('atlas-approval:pr-1:c1')
    expect(agentInputToken('pr-1')).toBe('atlas-input:pr-1')
    expect(agentApprovalToken({ threadId: 'pr-1', callId: 'c1' })).not.toBe(agentInputToken('pr-1'))
  })
})

describe('approvalOf', () => {
  test('keeps the answer and rejects a payload for another call', () => {
    expect(approvalOf({ payload: { approved: true }, callId: 'c1' })).toEqual({ approved: true })
    expect(approvalOf({ payload: { approved: true, callId: 'c1' }, callId: 'c1' })).toEqual({
      approved: true,
    })
    expect(() => approvalOf({ payload: { approved: true, callId: 'c2' }, callId: 'c1' })).toThrow(
      'names call c2',
    )
  })
})
