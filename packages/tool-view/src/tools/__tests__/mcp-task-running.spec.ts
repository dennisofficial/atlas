import { describe, expect, it } from 'bun:test'

import { toCallId } from '@dltech/atlas-core'

import { cloudElapsedOf } from '../../format/cloud'
import { ECallState } from '../../tool-runs'
import { toolSegmentsOf } from '../../view/segments'
import { toolViewOf } from '../../view/tool-view'
import { MCP_TASK_RUNNING_NOTE, openTaskCallIdsOf } from '../mcp'
import { aCall, CWD } from './fixture'

const settledAt = '2026-12-28T15:01:49.000Z'

const startedAt = '2026-12-28T15:01:46.000Z'

const runningCall = () => ({
  ...aCall({
    name: 'mcp__cubix-hosts__check_request',
    input: { request: 'players' },
    output: { status: 'working' },
    state: ECallState.Ok,
  }),
  callId: toCallId('call-task'),
  startedAt,
  settledAt,
})

describe('openTaskCallIdsOf', () => {
  it('collects the call ids of the open tasks', () => {
    const ids = openTaskCallIdsOf([{ toolCallId: 'a' }, { toolCallId: 'b' }])

    expect([...ids]).toEqual(['a', 'b'])
  })

  it('returns the same set when the tasks did not change between frames', () => {
    const first = openTaskCallIdsOf([{ toolCallId: 'a' }, { toolCallId: 'b' }])
    const second = openTaskCallIdsOf([{ toolCallId: 'b' }, { toolCallId: 'a' }])

    expect(second).toBe(first)
  })

  it('returns a new set when a task ended', () => {
    const first = openTaskCallIdsOf([{ toolCallId: 'a' }, { toolCallId: 'b' }])
    const second = openTaskCallIdsOf([{ toolCallId: 'b' }])

    expect(second).not.toBe(first)
    expect([...second]).toEqual(['b'])
  })

  it('is empty for no tasks', () => {
    expect(openTaskCallIdsOf([]).size).toBe(0)
  })
})

describe('a call whose task is open on the server', () => {
  it('says it is running on the server instead of its elapsed time', () => {
    const call = runningCall()
    const openTaskCallIds = openTaskCallIdsOf([{ toolCallId: 'call-task' }])

    const view = toolViewOf({ call, cwd: CWD, openTaskCallIds })

    expect(view.serverTask).toBe(true)
    expect(cloudElapsedOf(view)).toBe(MCP_TASK_RUNNING_NOTE)
    expect(MCP_TASK_RUNNING_NOTE).toBe('Running on the server')
  })

  it('says so on a row that comes from the segments of a step', () => {
    const [segment] = toolSegmentsOf({
      calls: [runningCall()],
      cwd: CWD,
      openTaskCallIds: openTaskCallIdsOf([{ toolCallId: 'call-task' }]),
    })

    expect(segment?.kind === 'alone' && segment.view.serverTask).toBe(true)
  })

  it('is a normal finished call once no task carries its call id', () => {
    const call = runningCall()
    const openTaskCallIds = openTaskCallIdsOf([{ toolCallId: 'another-call' }])

    const view = toolViewOf({ call, cwd: CWD, openTaskCallIds })

    expect(view.serverTask).toBeUndefined()
    expect(cloudElapsedOf(view)).toBe('3s')
  })

  it('is a normal finished call when no task list was given', () => {
    const view = toolViewOf({ call: runningCall(), cwd: CWD })

    expect(view.serverTask).toBeUndefined()
    expect(cloudElapsedOf(view)).toBe('3s')
  })

  it('holds its classification while the tasks did not change', () => {
    const call = runningCall()
    const openTaskCallIds = openTaskCallIdsOf([{ toolCallId: 'call-task' }])

    const first = toolViewOf({ call, cwd: CWD, openTaskCallIds })
    const second = toolViewOf({
      call,
      cwd: CWD,
      openTaskCallIds: openTaskCallIdsOf([{ toolCallId: 'call-task' }]),
    })

    expect(second.measure).toBe(first.measure)
  })
})

describe('a call that is not a task', () => {
  it('ignores the open tasks of another call', () => {
    const call = aCall({ name: 'read', input: { path: 'a.ts' }, output: { path: 'a.ts' } })
    const openTaskCallIds = openTaskCallIdsOf([{ toolCallId: 'call-task' }])

    expect(toolViewOf({ call, cwd: CWD, openTaskCallIds }).serverTask).toBeUndefined()
  })
})
