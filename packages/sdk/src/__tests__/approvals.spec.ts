import { describe, expect, test } from 'bun:test'
import { outstandingApproval, toCallId } from '@dltech/atlas-core'
import { answerApproval, EToolApproval, SdkApprovalError, type ApprovalAnswer } from '../approvals'
import { fileStore } from '../store'
import {
  THREAD,
  RUN,
  CALL,
  ids,
  storeDirectory,
  recordOver,
  freshRecord,
  callOf,
  requestedDrafts,
  rigOf,
  kindsOf,
} from './approval-fixture'

describe('the approval policy', () => {
  test('a tool that needs approval asks before it runs', async () => {
    const { inner, run } = await rigOf()

    const drafts = await run()

    expect(kindsOf(drafts)).toEqual(['approval-requested'])
    expect(drafts[0]).toMatchObject({ callId: CALL, reason: 'approval required to run write' })
    expect(inner.calls).toEqual([])
  })

  test('a needsApproval function sees the call input and can let it run', async () => {
    const seen: unknown[] = []
    const { inner, run } = await rigOf({
      needsApproval: (input: unknown) => {
        seen.push(input)
        return false
      },
    })

    const drafts = await run(callOf({ input: { path: 'b.txt' } }))

    expect(seen).toEqual([{ path: 'b.txt' }])
    expect(kindsOf(drafts)).toEqual(['tool-result'])
    expect(inner.calls).toEqual([CALL])
  })

  test('a policy record approves one tool without asking', async () => {
    const { inner, run } = await rigOf({ toolApproval: { write: EToolApproval.Approved } })

    expect(kindsOf(await run())).toEqual(['tool-result'])
    expect(inner.calls).toEqual([CALL])
  })

  test('a policy record denies one tool without asking', async () => {
    const { inner, run } = await rigOf({ toolApproval: { write: EToolApproval.Denied } })

    expect(await run()).toEqual([
      { type: 'tool-denied', callId: CALL, name: 'write', reason: 'approval denied for write' },
    ])
    expect(inner.calls).toEqual([])
  })

  test('a policy callback asks a person for one call', async () => {
    const requests: unknown[] = []
    const { inner, run } = await rigOf({
      toolApproval: async (request) => {
        requests.push(request)
        return EToolApproval.UserApproval
      },
    })

    expect(kindsOf(await run())).toEqual(['approval-requested'])
    expect(requests).toEqual([{ name: 'write', input: { path: 'a.txt' }, callId: CALL }])
    expect(inner.calls).toEqual([])
  })

  test('a policy that does not name the tool lets it run', async () => {
    const { inner, run } = await rigOf({
      needsApproval: undefined,
      toolApproval: { other: EToolApproval.Denied },
    })

    await run()

    expect(inner.calls).toEqual([CALL])
  })

  test('asking again for the same unanswered call writes no second request', async () => {
    const record = await freshRecord()
    const { inner, run } = await rigOf({ record })
    await record.append({ threadId: THREAD, runId: RUN, drafts: requestedDrafts() })

    expect(await run()).toEqual([])
    expect(inner.calls).toEqual([])
  })

  test('an unanswered call does not consult the policy again', async () => {
    let evaluated = 0
    const record = await freshRecord()
    const { inner, run } = await rigOf({
      record,
      toolApproval: async () => {
        evaluated += 1
        return EToolApproval.UserApproval
      },
    })
    await record.append({ threadId: THREAD, runId: RUN, drafts: await run() })

    expect(await run()).toEqual([])
    expect(evaluated).toBe(1)
    expect(inner.calls).toEqual([])
  })
})

describe('answering an approval', () => {
  test('an allowed call runs once after the store is reopened', async () => {
    const directory = await storeDirectory()
    const first = recordOver(fileStore(directory))
    const asked = await rigOf({ record: first }).then(({ run }) => run())
    await first.append({ threadId: THREAD, runId: RUN, drafts: asked })

    const reopened = recordOver(fileStore(directory))
    const { inner, run } = await rigOf({ record: reopened })
    await answerApproval({
      answer: { callId: CALL, approved: true },
      threadId: THREAD,
      record: reopened,
      ids,
    })

    expect(kindsOf(await run())).toEqual(['tool-result'])
    expect(inner.calls).toEqual([CALL])
  })

  test('a denied call is denied exactly once and never runs', async () => {
    const { inner, record, run } = await rigOf()
    await record.append({ threadId: THREAD, runId: RUN, drafts: requestedDrafts() })
    await answerApproval({
      answer: { callId: CALL, approved: false },
      threadId: THREAD,
      record,
      ids,
    })

    expect(kindsOf(await run())).toEqual(['tool-denied'])
    expect(inner.calls).toEqual([])
  })

  test('an answer that names another call is refused', async () => {
    const record = await freshRecord()
    await record.append({ threadId: THREAD, runId: RUN, drafts: requestedDrafts() })

    await expect(
      answerApproval({
        answer: { callId: 'other', approved: true },
        threadId: THREAD,
        record,
        ids,
      }),
    ).rejects.toThrow(SdkApprovalError)
  })

  test('an answer with nothing waiting is refused', async () => {
    const record = await freshRecord()

    await expect(
      answerApproval({ answer: { callId: CALL, approved: true }, threadId: THREAD, record, ids }),
    ).rejects.toThrow(SdkApprovalError)
  })

  test('a stored denial wins over a policy that now approves the tool', async () => {
    const record = await freshRecord()
    await record.append({ threadId: THREAD, runId: RUN, drafts: requestedDrafts() })
    await answerApproval({
      answer: { callId: CALL, approved: false },
      threadId: THREAD,
      record,
      ids,
    })

    const { inner, run } = await rigOf({
      record,
      toolApproval: { write: EToolApproval.Approved },
    })

    expect(await run()).toEqual([
      {
        type: 'tool-denied',
        callId: CALL,
        name: 'write',
        reason: 'the approval for this call was denied',
      },
    ])
    expect(inner.calls).toEqual([])
  })

  test('a stored allow wins over a policy that now denies the tool', async () => {
    const record = await freshRecord()
    await record.append({ threadId: THREAD, runId: RUN, drafts: requestedDrafts() })
    await answerApproval({
      answer: { callId: CALL, approved: true },
      threadId: THREAD,
      record,
      ids,
    })

    const { inner, run } = await rigOf({
      record,
      toolApproval: { write: EToolApproval.Denied },
    })

    expect(kindsOf(await run())).toEqual(['tool-result'])
    expect(inner.calls).toEqual([CALL])
  })

  test('an answer that is not a boolean is refused and the call stays paused', async () => {
    const { inner, record, run } = await rigOf()
    await record.append({ threadId: THREAD, runId: RUN, drafts: requestedDrafts() })

    await expect(
      answerApproval({
        answer: { callId: CALL, approved: 'yes' } as unknown as ApprovalAnswer,
        threadId: THREAD,
        record,
        ids,
      }),
    ).rejects.toThrow(SdkApprovalError)

    expect(outstandingApproval(await record.composedEvents({ threadId: THREAD }))).toBe(CALL)
    expect(await run()).toEqual([])
    expect(inner.calls).toEqual([])
  })

  test('two calls awaiting approval are answered independently', async () => {
    const second = toCallId('call-2')
    const { inner, record, run } = await rigOf()
    await record.append({
      threadId: THREAD,
      runId: RUN,
      drafts: [...requestedDrafts(), ...requestedDrafts(second)],
    })

    await answerApproval({
      answer: { callId: second, approved: true },
      threadId: THREAD,
      record,
      ids,
    })

    expect(kindsOf(await run(callOf({ callId: second })))).toEqual(['tool-result'])
    expect(await run()).toEqual([])
    expect(inner.calls).toEqual([second])
  })

  test('an answer already used cannot approve a later call', async () => {
    const { inner, record, run } = await rigOf()
    await record.append({ threadId: THREAD, runId: RUN, drafts: requestedDrafts() })
    await answerApproval({
      answer: { callId: CALL, approved: true },
      threadId: THREAD,
      record,
      ids,
    })

    await expect(
      answerApproval({ answer: { callId: CALL, approved: true }, threadId: THREAD, record, ids }),
    ).rejects.toThrow(SdkApprovalError)
    expect(kindsOf(await run(callOf({ callId: 'call-2' })))).toEqual(['approval-requested'])
    expect(inner.calls).toEqual([])
  })

  test('a later call that reuses the call id asks again instead of reusing the answer', async () => {
    const { inner, record, run } = await rigOf()
    await record.append({ threadId: THREAD, runId: RUN, drafts: requestedDrafts() })
    await answerApproval({
      answer: { callId: CALL, approved: true },
      threadId: THREAD,
      record,
      ids,
    })
    await record.append({
      threadId: THREAD,
      runId: RUN,
      drafts: [{ type: 'tool-called', callId: CALL, name: 'write', ordinal: 2 }],
    })

    expect(kindsOf(await run())).toEqual(['approval-requested'])
    expect(inner.calls).toEqual([])
  })
})
