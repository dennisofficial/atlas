import { describe, expect, it } from 'bun:test'

import { ECallState, type ToolCall } from '@dltech/atlas-client/transcript'
import { toCallId } from '@dltech/atlas-core'
import { openTaskCallIdsOf } from '@dltech/atlas-tool-view'

import { toolRowModelOf } from '../components/tool-row-model'

const call: ToolCall = {
  callId: toCallId('call-task'),
  name: 'mcp__cubix-hosts__check_request',
  input: { request: 'players' },
  output: { status: 'working' },
  modelText: '',
  state: ECallState.Ok,
  note: null,
  at: '2026-12-28T15:01:46.000Z',
  settledAt: '2026-12-28T15:01:49.000Z',
  attachments: [],
}

describe('the tool row of a call whose task runs on the server', () => {
  it('says it is running on the server', () => {
    const model = toolRowModelOf({
      call,
      change: undefined,
      openTaskCallIds: openTaskCallIdsOf([{ toolCallId: 'call-task' }]),
    })
    expect(model.view.serverTask).toBe(true)
    expect(model.description).toBe('Running on the server')
  })

  it('is a normal finished call once the task is gone', () => {
    const model = toolRowModelOf({
      call,
      change: undefined,
      openTaskCallIds: openTaskCallIdsOf([{ toolCallId: 'another-call' }]),
    })
    expect(model.view.serverTask).toBeUndefined()
    expect(model.description).toBe('3s')
  })

  it('is a normal finished call when no open task set is given', () => {
    const model = toolRowModelOf({ call, change: undefined })
    expect(model.view.serverTask).toBeUndefined()
    expect(model.description).toBe('3s')
  })
})
