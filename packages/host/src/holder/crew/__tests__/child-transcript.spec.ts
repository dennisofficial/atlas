import { describe, expect, it } from 'bun:test'
import {
  EAgentStart,
  EAgentStatus,
  EAttachmentStore,
  EEffort,
  EModelFallbackReason,
  refKey,
  type Attachment,
  type EventDraft,
  type ModelChoice,
  type ThreadId,
} from '@dltech/atlas-core'

import type { HeldSessionDeps } from '../../held-session-deps'
import type { RoleModelChoice } from '../../ports'
import type { SessionRecord } from '../../record/record-adapter'
import { ChildTranscript } from '../child-transcript'
import { fakeEventCache } from '../../__tests__/fake-event-cache'

const PARENT = 'thread-parent' as ThreadId
const CHILD = 'thread-child' as ThreadId
const ROLE = 'general-purpose'

const MAIN: ModelChoice = {
  ref: { providerId: 'anthropic', modelId: 'claude-sonnet-4-5' },
  effort: EEffort.High,
  fast: false,
}

const OTHER = { providerId: 'openai', modelId: 'gpt-5' }

const label = (ref: { providerId: string; modelId: string }): string => `${ref.modelId} label`

const transcriptOf = (
  choice: RoleModelChoice,
  posted: string[],
  seq = 0,
): { transcript: ChildTranscript; appends: EventDraft[][]; receipts: string[] } => {
  const appends: EventDraft[][] = []
  const receipts: string[] = []
  const deps = {
    sessionId: 'session-1',
    ids: { nextRunId: () => 'run-1' },
    plane: {
      post: async (message: { payload: string; receipt?: string | undefined }) => {
        posted.push(message.payload)
        if (message.receipt !== undefined) receipts.push(message.receipt)
      },
      readInbox: async () => [],
    },
  } as unknown as HeldSessionDeps
  const record = {
    append: async (args: { drafts: readonly EventDraft[] }) => {
      appends.push([...args.drafts])
    },
    eventCache: () => fakeEventCache({ events: () => [] }),
  } as unknown as SessionRecord
  const transcript = new ChildTranscript({
    deps,
    runtime: { modelLabelOf: label },
    model: choice,
    parentRecord: record,
    parentThreadId: PARENT,
    agentId: CHILD,
    agentType: ROLE,
    intent: 'probe',
    group: undefined,
    lastSeq: () => seq,
  })
  return { transcript, appends, receipts }
}

describe('ChildTranscript', () => {
  it('writes the fallback straight after the spawn when the child model is unavailable', async () => {
    const { transcript, appends } = transcriptOf({ ...MAIN, unavailable: OTHER }, [])
    await transcript.spawned({ worktree: undefined })
    expect(appends).toEqual([
      [
        {
          type: 'agent-spawned',
          agentId: CHILD,
          agentType: ROLE,
          intent: 'probe',
          mode: EAgentStart.Fresh,
          model: {
            ref: refKey(MAIN.ref),
            label: label(MAIN.ref),
            effort: MAIN.effort,
            fast: MAIN.fast,
          },
        },
        {
          type: 'model-fell-back',
          role: ROLE,
          agentId: CHILD,
          from: { ref: refKey(OTHER), label: label(OTHER) },
          to: { ref: refKey(MAIN.ref), label: label(MAIN.ref) },
          reason: EModelFallbackReason.ProviderNotConnected,
        },
      ],
    ])
  })

  it('records the resolved child model on the spawn it writes', async () => {
    const { transcript, appends } = transcriptOf(MAIN, [])
    await transcript.spawned({ worktree: undefined })
    expect(appends[0]?.[0]).toMatchObject({
      type: 'agent-spawned',
      model: { ref: 'anthropic/claude-sonnet-4-5', label: label(MAIN.ref) },
    })
  })

  it('spawns alone when the child model is reachable', async () => {
    const { transcript, appends } = transcriptOf(MAIN, [])
    await transcript.spawned({ worktree: undefined })
    expect(appends.map((drafts) => drafts.map((draft) => draft.type))).toEqual([['agent-spawned']])
  })

  it('blames the credential when the model falls back during a turn', async () => {
    const { transcript, appends } = transcriptOf(MAIN, [])
    await transcript.fellBack({ from: OTHER, to: MAIN.ref })
    expect(appends).toEqual([
      [
        {
          type: 'model-fell-back',
          role: ROLE,
          agentId: CHILD,
          from: { ref: refKey(OTHER), label: label(OTHER) },
          to: { ref: refKey(MAIN.ref), label: label(MAIN.ref) },
          reason: EModelFallbackReason.CredentialFailed,
        },
      ],
    ])
  })

  it('posts the ending as its own notice even when a report already woke the parent', async () => {
    const posted: string[] = []
    const { transcript } = transcriptOf(MAIN, posted, 12)
    await transcript.reported({ text: 'stuck' })
    await transcript.ended({
      draft: transcript.endingDraft({
        progress: {
          turns: 1,
          toolCalls: 0,
          prose: '',
          lastTool: undefined,
          attachments: [],
          filesChanged: null,
        },
        status: EAgentStatus.Finished,
        failure: undefined,
        killedBy: undefined,
      }),
    })
    expect(posted).toHaveLength(2)
    expect(posted[0]).toContain('"agent-reported"')
    expect(posted[1]).toContain('"agent-ended"')
    expect(JSON.parse(posted[0] ?? '{}').clientId).toBe(`agent-reported:${CHILD}:12`)
    expect(JSON.parse(posted[1] ?? '{}').clientId).toBe(`agent-ended:${CHILD}:12`)
  })

  it('carries the final answer attachments the child already stored into the ending', () => {
    const { transcript } = transcriptOf(MAIN, [], 12)
    const shot: Attachment = {
      id: 'image-1',
      name: 'shot.png',
      mediaType: 'image/png',
      size: 3,
      source: '/tmp/shot.png',
      content: { store: EAttachmentStore.Upload, uploadId: 'up-1', pathname: 'uploads/up-1' },
    }
    const draft = transcript.endingDraft({
      progress: {
        turns: 1,
        toolCalls: 0,
        prose: 'see ![shot](/tmp/shot.png)',
        lastTool: undefined,
        attachments: [shot],
        filesChanged: null,
      },
      status: EAgentStatus.Finished,
      failure: undefined,
      killedBy: undefined,
    })

    expect(draft).toMatchObject({
      type: 'agent-ended',
      prose: 'see ![shot](/tmp/shot.png)',
      attachments: [shot],
    })
  })

  it('keys a report by a receipt only when the report carries a client id', async () => {
    const posted: string[] = []
    const { transcript, receipts } = transcriptOf(MAIN, posted, 12)
    await transcript.reported({ text: 'stuck' })
    expect(receipts).toEqual([])
    await transcript.reported({ text: 'done', clientId: 'call-1.0' })
    expect(receipts).toEqual(['call-1.0'])
    expect(JSON.parse(posted[1] ?? '{}').clientId).toBe('call-1.0')
  })
})
