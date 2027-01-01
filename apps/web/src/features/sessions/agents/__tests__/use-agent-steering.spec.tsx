import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act } from 'react'
import type { Root } from 'react-dom/client'

import { pendingInputsOf, type RecordEvent, type RecordEventBody } from '@dltech/atlas-core'
import { mintEvents } from '@dltech/atlas-client/stream-fixture'
import type { SessionCommandInput } from '@dltech/atlas-protocol'

import { EMPTY_SPAWN_FEED } from '@/features/threads/data/transcript-spawn-feed'

import { NOT_SENT_LABEL } from '../../data/queued-transcript'
import { sessionsApi } from '../../data/sessions-api'
import { AgentComposer } from '../agent-composer'
import { useAgentSteering } from '../use-agent-steering'

const queries = new QueryClient()
const SESSION = 's1'
const REDIRECT = 'skip the log and run the stage spec'

let commands: SessionCommandInput[] = []
let fails = false
let root: Root | null = null
let shown: ReturnType<typeof useAgentSteering> | undefined

const command = spyOn(sessionsApi, 'command').mockImplementation(async (input) => {
  commands.push(input)
  if (fails) throw new Error('offline')
  return {}
})

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  command.mockRestore()
  await unregisterDom()
})

beforeEach(() => {
  commands = []
  fails = false
})

afterEach(async () => {
  const mounted = root
  if (mounted !== null) await act(async () => mounted.unmount())
  root = null
  document.body.innerHTML = ''
})

function Probe(props: { agentId: string; working: boolean; events: readonly RecordEvent[] }) {
  shown = useAgentSteering({
    sessionId: SESSION,
    agentId: props.agentId,
    working: props.working,
    snapshot: {
      events: props.events,
      foldable: props.events,
      pending: pendingInputsOf(props.events),
    },
    items: [],
    spawns: EMPTY_SPAWN_FEED,
  })
  return (
    <AgentComposer
      sessionId={SESSION}
      agentId={props.agentId}
      model={undefined}
      context={null}
      steering={shown.steering}
    />
  )
}

const render = async (props: {
  agentId: string
  working: boolean
  events?: readonly RecordEvent[]
}) => {
  const { createRoot } = await import('react-dom/client')
  root ??= createRoot(document.body.appendChild(document.createElement('div')))
  const mounted = root
  await act(async () =>
    mounted.render(
      <QueryClientProvider client={queries}>
        <Probe events={[]} {...props} />
      </QueryClientProvider>,
    ),
  )
}

const send = async (text: string) => {
  await act(async () => shown?.steering.onDraftChange(text))
  await act(async () => document.querySelector<HTMLElement>('button[aria-label="Send"]')?.click())
}

const clientIdSent = (): string => {
  const args = (commands.at(-1)?.args ?? {}) as { clientId?: unknown }
  if (typeof args.clientId !== 'string') throw new Error('the message carried no client id')
  return args.clientId
}

const inputRow = (clientId: string): RecordEventBody => ({
  type: 'input-posted',
  inboxId: 7,
  kind: 'message',
  postedAt: '2027-01-01T10:00:00.000Z',
  message: { text: REDIRECT, clientId },
})

describe('steering a sub-agent from its pane', () => {
  it('sends the message to this sub-agent, and shows it at once', async () => {
    await render({ agentId: 'steer-send', working: true })
    await send(REDIRECT)

    expect(commands).toEqual([
      {
        sessionId: SESSION,
        name: 'agent',
        args: {
          action: 'say',
          agentId: 'steer-send',
          text: REDIRECT,
          clientId: clientIdSent(),
        },
      },
    ])
    expect(shown?.queued.rows).toHaveLength(1)
    expect(shown?.steering.draft).toBe('')
  })

  it('shows the message once after the log of the sub-agent holds it', async () => {
    await render({ agentId: 'steer-once', working: true })
    await send(REDIRECT)
    const clientId = clientIdSent()

    const waiting = mintEvents({ bodies: [inputRow(clientId)] })
    await render({ agentId: 'steer-once', working: true, events: waiting })
    expect(shown?.queued.rows).toHaveLength(1)
    expect(shown?.queued.rows[0]?.withdraw?.disabled).toBe(true)

    const read = mintEvents({
      bodies: [inputRow(clientId), { type: 'user-said', text: REDIRECT, clientId, inboxId: 7 }],
    })
    await render({ agentId: 'steer-once', working: true, events: read })
    expect(shown?.queued.rows).toEqual([])
    expect(shown?.transcript).toEqual([])
  })

  it('keeps a message that did not go out, and retries it under the same id', async () => {
    fails = true
    await render({ agentId: 'steer-retry', working: true })
    await send(REDIRECT)
    expect(shown?.queued.rows[0]?.label).toBe(NOT_SENT_LABEL)

    fails = false
    const first = clientIdSent()
    await act(async () => shown?.queued.onRetry?.(first))
    expect(commands).toHaveLength(2)
    expect(clientIdSent()).toBe(first)
  })

  it('stops a running sub-agent, and offers no Stop for an ended one', async () => {
    await render({ agentId: 'steer-stop', working: true })
    await act(async () => document.querySelector<HTMLElement>('button[aria-label="Stop"]')?.click())
    expect(commands).toEqual([
      { sessionId: SESSION, name: 'agent', args: { action: 'stop', agentId: 'steer-stop' } },
    ])

    await render({ agentId: 'steer-stop', working: false })
    expect(document.querySelector('button[aria-label="Stop"]')).toBeNull()
    expect(document.querySelector('textarea')).not.toBeNull()
  })
})
