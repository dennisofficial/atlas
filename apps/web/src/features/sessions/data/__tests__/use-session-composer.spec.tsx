import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'

import { pendingInputsOf, type RecordEvent, type RecordEventBody } from '@dltech/atlas-core'
import {
  ESendState,
  optimisticPlacementOf,
  type OptimisticPlacement,
} from '@dltech/atlas-client/stream'
import { mintEvents } from '@dltech/atlas-client/stream-fixture'

import type { StagedMessage } from '../queued-messages'
import { useSessionComposer } from '../use-session-composer'
import { useStagedMessages } from '../use-staged-messages'

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
})

type PostInput = { clientId?: string | undefined; text: string }
type Post = (input: PostInput) => Promise<{ inboxId: number }>

type Handles = {
  composer?: ReturnType<typeof useSessionComposer>
  stage?: ReturnType<typeof useStagedMessages>['stage']
  staged: readonly StagedMessage[]
  placement: OptimisticPlacement<StagedMessage>
}

const mount = async (args: { sessionId: string; working?: boolean; post: Post }) => {
  const { createRoot } = await import('react-dom/client')
  const root = createRoot(document.createElement('div'))
  const handles: Handles = {
    staged: [],
    placement: { transcript: [], queue: [], hiddenInboxIds: new Set() },
  }
  const api = { post: args.post }
  function Probe({ events }: { events: readonly RecordEvent[] }) {
    const composer = useSessionComposer({
      sessionId: args.sessionId,
      working: args.working ?? false,
      api,
    })
    const staged = useStagedMessages({
      sessionId: args.sessionId,
      events,
      pending: pendingInputsOf(events),
      draft: composer.draft,
      onDraftChange: composer.setDraft,
      onRestoreAttachments: () => undefined,
    })
    handles.composer = composer
    handles.stage = staged.stage
    handles.staged = staged.staged
    handles.placement = optimisticPlacementOf({
      staged: staged.staged,
      events,
      pending: pendingInputsOf(events),
    })
    return null
  }
  const render = async (events: readonly RecordEvent[] = []) =>
    act(async () => root.render(<Probe events={events} />))
  await render()
  const send = async (text: string) => {
    await act(async () => {
      handles.composer?.setDraft(text)
    })
    await act(async () => {
      void handles.composer?.handleSubmit({
        text,
        stage: (message) => handles.stage?.(message),
        onSent: () => undefined,
      })
    })
  }
  return { handles, render, send, unmount: () => act(async () => root.unmount()) }
}

const deferred = () => {
  let resolve: () => void = () => undefined
  let reject: (failure: Error) => void = () => undefined
  const promise = new Promise<void>((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}

const durableRows = (args: { clientId: string; text: string }): RecordEvent[] => {
  const bodies: RecordEventBody[] = [
    {
      type: 'input-posted',
      inboxId: 1,
      kind: 'message',
      postedAt: '2026-11-30T10:00:00.000Z',
      message: { text: args.text, clientId: args.clientId },
    },
    { type: 'user-said', text: args.text, clientId: args.clientId, inboxId: 1 },
  ]
  return mintEvents({ bodies })
}

describe('useSessionComposer optimistic send', () => {
  it('shows the message in the transcript before the POST returns and clears the draft', async () => {
    const gate = deferred()
    const posted: PostInput[] = []
    const view = await mount({
      sessionId: 'optimistic-show',
      post: async (input) => {
        posted.push(input)
        await gate.promise
        return { inboxId: 1 }
      },
    })

    await view.send('ship it')

    expect(view.handles.placement.transcript.map((entry) => entry.text)).toEqual(['ship it'])
    expect(view.handles.composer?.draft).toBe('')
    expect(posted).toHaveLength(1)
    expect(view.handles.placement.transcript[0]?.clientId).toBe(posted[0]?.clientId)
    await act(async () => gate.resolve())
    await view.unmount()
  })

  it('queues the message while a turn is open', async () => {
    const gate = deferred()
    const view = await mount({
      sessionId: 'optimistic-queue',
      working: true,
      post: async () => {
        await gate.promise
        return { inboxId: 1 }
      },
    })

    await view.send('and this')

    expect(view.handles.placement.queue.map((entry) => entry.text)).toEqual(['and this'])
    expect(view.handles.placement.transcript).toEqual([])
    await act(async () => gate.resolve())
    await view.unmount()
  })

  it('shows no duplicate when the durable rows arrive before the POST returns', async () => {
    const gate = deferred()
    let clientId: string | undefined
    const view = await mount({
      sessionId: 'optimistic-sse-first',
      post: async (input) => {
        clientId = input.clientId
        await gate.promise
        return { inboxId: 1 }
      },
    })
    await view.send('ship it')

    await view.render(durableRows({ clientId: clientId ?? '', text: 'ship it' }))

    expect(view.handles.placement.transcript).toEqual([])
    expect(view.handles.placement.queue).toEqual([])
    expect(view.handles.staged).toEqual([])
    await act(async () => gate.resolve())
    expect(view.handles.staged).toEqual([])
    await view.unmount()
  })

  it('keeps the text as a failed queued row when the POST fails, then retries with the same key', async () => {
    const attempts: PostInput[] = []
    const view = await mount({
      sessionId: 'optimistic-failure',
      post: async (input) => {
        attempts.push(input)
        if (attempts.length === 1) throw new Error('offline')
        return { inboxId: 1 }
      },
    })

    await view.send('do not lose me')

    expect(view.handles.placement.transcript).toEqual([])
    expect(view.handles.placement.queue.map((entry) => entry.text)).toEqual(['do not lose me'])
    expect(view.handles.placement.queue[0]?.sendState).toBe(ESendState.Failed)

    await act(async () => view.handles.composer?.handleRetry(attempts[0]?.clientId ?? ''))

    expect(attempts).toHaveLength(2)
    expect(attempts[1]?.clientId).toBe(attempts[0]?.clientId)
    expect(attempts[1]?.text).toBe('do not lose me')
    expect(view.handles.placement.queue).toEqual([])
    expect(view.handles.placement.transcript.map((entry) => entry.text)).toEqual(['do not lose me'])
    await view.unmount()
  })

  it('ignores a POST failure once the durable rows show the message landed', async () => {
    const gate = deferred()
    let clientId: string | undefined
    const view = await mount({
      sessionId: 'optimistic-late-failure',
      post: async (input) => {
        clientId = input.clientId
        await gate.promise
        return { inboxId: 1 }
      },
    })
    await view.send('landed anyway')
    await view.render(durableRows({ clientId: clientId ?? '', text: 'landed anyway' }))

    await act(async () => gate.reject(new Error('timeout')))

    expect(view.handles.staged).toEqual([])
    expect(view.handles.placement.queue).toEqual([])
    await view.unmount()
  })

  it('posts two quick sends in order and shows both at once', async () => {
    const gate = deferred()
    const posted: string[] = []
    const view = await mount({
      sessionId: 'optimistic-order',
      post: async (input) => {
        posted.push(input.text)
        if (posted.length === 1) await gate.promise
        return { inboxId: posted.length }
      },
    })

    await view.send('first')
    await view.send('second')

    expect(view.handles.placement.transcript.map((entry) => entry.text)).toEqual([
      'first',
      'second',
    ])
    expect(posted).toEqual(['first'])
    await act(async () => gate.resolve())
    expect(posted).toEqual(['first', 'second'])
    await view.unmount()
  })
})
