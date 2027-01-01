import type { ApiClient } from '@dltech/atlas-api-router'
import type { PendingInputsState, RecordEvent } from '@dltech/atlas-core'
import type { SessionCommandInput } from '@dltech/atlas-protocol'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'

import { ERowKind } from '../../rows'
import { eventSchema } from '../registered-plugins'
import type { AgentMessages } from '../use-agent-messages'

let minted = 0

mock.module('expo-crypto', () => ({
  randomUUID: () => {
    minted += 1
    return `client-${minted}`
  },
}))

const { useAgentMessages } = await import('../use-agent-messages')

const calls: SessionCommandInput[] = []
let settle: (() => void) | undefined
let reject: ((error: Error) => void) | undefined

const api = {
  sessions: {
    command: {
      mutate: (input: SessionCommandInput) => {
        calls.push(input)
        return new Promise((resolve, fail) => {
          settle = () => resolve({})
          reject = fail
        })
      },
    },
  },
} as unknown as ApiClient

const eventOf = (args: { seq: number; agentId: string; body: Record<string, unknown> }) =>
  eventSchema.parse({
    id: `evt_${args.seq}`,
    seq: args.seq,
    threadId: args.agentId,
    runId: 'run_1',
    depth: 0,
    at: '2026-12-31T10:00:00.000Z',
    epoch: 0,
    prevHash: '0'.repeat(64),
    ...args.body,
  })

type Log = { events: readonly RecordEvent[]; pending: PendingInputsState; working: boolean }

const IDLE: Log = { events: [], pending: { pending: [] }, working: false }
const NOTHING_DOCKED = { docked: [], shells: [] }

const notices: (string | undefined)[] = []
const handleNotice = (notice: string | undefined) => void notices.push(notice)

const mount = async (args: { agentId: string; parentThreadId?: string }) => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  const root = createRoot(container)
  const seen: { current?: AgentMessages } = {}

  const Probe = ({ log }: { log: Log }) => {
    seen.current = useAgentMessages({
      api,
      sessionId: 'ses_1',
      agentId: args.agentId,
      parentThreadId: args.parentThreadId,
      snapshot: { events: log.events, pending: log.pending },
      view: NOTHING_DOCKED,
      working: log.working,
      now: Date.parse('2026-12-31T10:00:01.000Z'),
      onNotice: handleNotice,
    })
    return null
  }

  const render = async (log: Log) => {
    await act(async () => root.render(<Probe log={log} />))
  }
  await render(IDLE)

  const messages = (): AgentMessages => {
    if (seen.current === undefined) throw new Error('the hook is not rendered')
    return seen.current
  }
  const composer = () => {
    const held = messages().composer
    if (held === undefined) throw new Error('this thread has no composer')
    return held
  }

  return {
    messages,
    composer,
    render,
    send: async (args: { text: string; fails?: boolean }): Promise<boolean> => {
      let sent: Promise<boolean> | undefined
      await act(async () => {
        sent = composer().onSend({ text: args.text, attachments: [] })
      })
      await act(async () => {
        if (args.fails === true) reject?.(new Error('offline'))
        else settle?.()
      })
      return (await sent) ?? false
    },
    unmount: async () => {
      await act(async () => root.unmount())
    },
  }
}

const shownIdsOf = (messages: AgentMessages): string[] => [
  ...messages.stagedRows.map((row) => row.id),
  ...messages.queued.rows.map((row) => row.id),
]

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

afterEach(() => {
  calls.length = 0
  notices.length = 0
  minted = 0
  settle = undefined
  reject = undefined
})

describe('messaging a sub-agent', () => {
  it('posts the agent command with the text and the client id', async () => {
    const screen = await mount({ agentId: 'thr_say' })

    expect(await screen.send({ text: '  look at the tests  ' })).toBe(true)

    expect(calls).toEqual([
      {
        sessionId: 'ses_1',
        name: 'agent',
        args: {
          action: 'say',
          agentId: 'thr_say',
          text: 'look at the tests',
          clientId: 'client-1',
        },
      },
    ])
    await screen.unmount()
  })

  it('sends nothing for blank text', async () => {
    const screen = await mount({ agentId: 'thr_blank' })

    expect(await screen.send({ text: '   ' })).toBe(false)

    expect(calls).toEqual([])
    await screen.unmount()
  })

  it('shows the message at once and never twice as the log catches up', async () => {
    const agentId = 'thr_settle'
    const screen = await mount({ agentId })
    await screen.send({ text: 'stop after the first file' })

    expect(shownIdsOf(screen.messages())).toEqual(['client-1'])
    expect(screen.messages().stagedRows.map((row) => row.kind)).toEqual([ERowKind.Message])

    const message = { text: 'stop after the first file', clientId: 'client-1' }
    const posted = eventOf({
      seq: 1,
      agentId,
      body: {
        type: 'input-posted',
        inboxId: 7,
        postedAt: '2026-12-31T10:00:00.000Z',
        kind: 'message',
        message,
      },
    })
    await screen.render({
      events: [posted],
      pending: {
        pending: [{ inboxId: 7, seq: 1, at: '2026-12-31T10:00:00.000Z', kind: 'message', message }],
      },
      working: true,
    })
    expect(shownIdsOf(screen.messages())).toEqual(['client-1'])
    expect(screen.messages().stagedRows).toEqual([])

    const said = eventOf({
      seq: 2,
      agentId,
      body: { type: 'user-said', text: message.text, clientId: 'client-1', inboxId: 7 },
    })
    await screen.render({ events: [posted, said], pending: { pending: [] }, working: true })
    expect(shownIdsOf(screen.messages())).toEqual([])
    await screen.unmount()
  })

  it('queues a staged message while the sub-agent works', async () => {
    const screen = await mount({ agentId: 'thr_busy' })
    await screen.render({ ...IDLE, working: true })

    await screen.send({ text: 'and the docs' })

    expect(screen.messages().stagedRows).toEqual([])
    expect(screen.messages().queued.rows.map((row) => row.id)).toEqual(['client-1'])
    expect(screen.messages().queued.blocking).toBeUndefined()
    await screen.unmount()
  })

  it('offers no edit or remove for a staged row', async () => {
    const screen = await mount({ agentId: 'thr_fixed' })
    await screen.render({ ...IDLE, working: true })
    await screen.send({ text: 'and the docs' })

    expect(screen.messages().queued.rows[0]?.withdrawInboxId).toBeUndefined()
    await screen.unmount()
  })

  it('keeps the client id when a failed send is tried again', async () => {
    const screen = await mount({ agentId: 'thr_retry' })

    expect(await screen.send({ text: 'again', fails: true })).toBe(false)
    expect(shownIdsOf(screen.messages())).toEqual([])
    expect(await screen.send({ text: 'again' })).toBe(true)
    expect(await screen.send({ text: 'next' })).toBe(true)

    expect(calls.map((call) => call.args)).toMatchObject([
      { clientId: 'client-1' },
      { clientId: 'client-1' },
      { clientId: 'client-2' },
    ])
    await screen.unmount()
  })
})

describe('stopping a sub-agent', () => {
  it('offers no stop while it is not working', async () => {
    const screen = await mount({ agentId: 'thr_idle' })

    expect(screen.composer().working).toBe(false)
    expect(screen.composer().onStop).toBeUndefined()
    await screen.unmount()
  })

  it('posts one stop while the request is in flight, and another after it', async () => {
    const screen = await mount({ agentId: 'thr_stop' })
    await screen.render({ ...IDLE, working: true })

    await act(async () => {
      screen.composer().onStop?.()
      screen.composer().onStop?.()
    })
    expect(calls).toEqual([
      { sessionId: 'ses_1', name: 'agent', args: { action: 'stop', agentId: 'thr_stop' } },
    ])

    await act(async () => settle?.())
    await act(async () => screen.composer().onStop?.())
    expect(calls).toHaveLength(2)
    await act(async () => settle?.())
    await screen.unmount()
  })

  it('says so when the stop request fails', async () => {
    const screen = await mount({ agentId: 'thr_stop_fails' })
    await screen.render({ ...IDLE, working: true })

    await act(async () => screen.composer().onStop?.())
    await act(async () => reject?.(new Error('offline')))

    expect(notices.at(-1)).toBe('Could not stop this sub-agent. Try again.')
    await screen.unmount()
  })
})

describe('a nested sub-agent', () => {
  it('gets no composer, so the screen keeps the model bar', async () => {
    const screen = await mount({ agentId: 'thr_nested', parentThreadId: 'thr_parent' })

    expect(screen.messages().composer).toBeUndefined()
    await screen.unmount()
  })
})
