import { toCallId, type EventDraft } from '@dltech/atlas-core'
import { ECallFailure } from '@dltech/atlas-protocol'
import { describe, expect, it } from 'bun:test'

import {
  answerRigOf,
  CALL,
  cancelEntryOf,
  entryOf,
  inputRequest,
  PATH,
  VALUE,
} from './operator-answer-rig'

const refusal = (reason: string): string =>
  `the operator did not deliver a value: ${reason}. No value arrived, so nothing was written or typed; ask again with a fresh request if the value is still needed.`

const parkedCallOf = (name: string): EventDraft[] => {
  const callId = toCallId(`call_${name}`)
  return [
    { type: 'tool-called', callId, name, input: {}, ordinal: 0 },
    { type: 'tool-dispatched', callId, name },
    { type: 'tool-parked', callId, name, request: inputRequest },
  ]
}

describe('what the record holds after an operator answer', () => {
  it('records a value written to a file', async () => {
    const rig = answerRigOf()

    await rig.intake.handle(entryOf())

    expect(rig.appended).toMatchObject([
      {
        output: { outcome: 'delivered', path: PATH, bytes: VALUE.length },
        modelText: `the operator's value was written to ${PATH} (${VALUE.length} bytes, mode 0600). Read it from there and never paste it into a message.`,
      },
    ])
  })

  it('records a value typed into a shell', async () => {
    const rig = answerRigOf({ kind: 'shell' })

    await rig.intake.handle(entryOf())

    expect(rig.appended).toMatchObject([
      {
        output: { outcome: 'delivered', bytes: VALUE.length + 1 },
        modelText: `the operator's value was typed into the stdin of shell shl_1 (${VALUE.length + 1} bytes). Read the shell's output to see what the CLI did with it.`,
      },
    ])
  })

  it('records a cancel with its refusal', async () => {
    const rig = answerRigOf()

    await rig.intake.handle(cancelEntryOf())

    const reason = 'the operator cancelled the request'
    expect(rig.appended).toMatchObject([
      { output: { outcome: 'cancelled', reason }, error: { message: refusal(reason) } },
    ])
  })

  it('records a failed delivery with its refusal', async () => {
    const rig = answerRigOf({ failure: { code: ECallFailure.PermissionDenied, op: 'writeFile' } })

    await rig.intake.handle(entryOf())

    const reason = 'the value could not be written: writeFile refused'
    expect(rig.appended).toMatchObject([
      { output: { outcome: 'failed', reason }, error: { message: refusal(reason) } },
    ])
  })

  it('cancels both operator tools and leaves any other parked call open', async () => {
    const rig = answerRigOf({
      drafts: ['operator_input', 'operator_shell_input', 'another_tool'].flatMap(parkedCallOf),
    })

    await rig.intake.cancelOpen({ reason: 'stopped' })

    expect(rig.appended).toMatchObject([
      { callId: 'call_operator_input', name: 'operator_input' },
      { callId: 'call_operator_shell_input', name: 'operator_shell_input' },
    ])
  })

  it('ignores an answer that carries both a value and a cancel', async () => {
    const rig = answerRigOf()
    const both = JSON.stringify({ callId: CALL, sealedValue: 'x', cancel: true })

    const outcome = await rig.intake.handle({ ...entryOf(), payload: both })

    expect(outcome.wakesTurn).toBe(false)
    expect(rig.appended).toEqual([])
  })
})
