import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { toCallId } from '@dltech/atlas-core'
import { ECallState, type ToolCall } from '@dltech/atlas-client/transcript'

type Handlers = { onData(value: unknown): void }

const opened: { input: unknown; handlers: Handlers }[] = []
let closed = 0

const realApiClient = { ...(await import('@/lib/api-client')) }

mock.module('@/lib/api-client', () => ({
  ...realApiClient,
  api: {
    commandOutput: {
      watch: {
        subscribe: (input: unknown, handlers: Handlers) => {
          opened.push({ input, handlers })
          return {
            unsubscribe: () => {
              closed += 1
            },
          }
        },
      },
    },
  },
}))

const { ToolPictureSessionProvider } = await import('../tool-picture-session')
const { ToolRow } = await import('../transcript-tool-row')
const { toolCallItemOf } = await import('../../data/transcript-tools')

const RUNNING: ToolCall = {
  callId: toCallId('cal-1'),
  name: 'bash',
  input: { command: 'bun run build', description: 'Build the app' },
  output: undefined,
  modelText: '',
  state: ECallState.Pending,
  note: null,
  at: null,
  settledAt: null,
  attachments: [],
}

const ENDED: ToolCall = {
  ...RUNNING,
  state: ECallState.Ok,
  output: { stdout: 'built in 2s\n', stderr: '', exitCode: 3 },
  modelText: 'built in 2s\n\nExit code: 3',
}

let host: HTMLElement
let root: Root

const render = (call: ToolCall) =>
  act(async () =>
    root.render(
      <ToolPictureSessionProvider value="ses-1">
        <ToolRow call={toolCallItemOf(call)} onOpenChanges={null} />
      </ToolPictureSessionProvider>,
    ),
  )

const toggle = () =>
  act(async () => {
    const trigger = host.querySelector('[data-part="trigger"]')
    if (!(trigger instanceof HTMLElement)) throw new Error('the row does not open')
    trigger.click()
  })

const textOf = (slot: string): string | undefined =>
  host.querySelector(`[data-part="terminal"] [data-slot="${slot}"]`)?.textContent ?? undefined

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

beforeEach(() => {
  opened.length = 0
  closed = 0
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterAll(async () => {
  mock.module('@/lib/api-client', () => realApiClient)
  await unregisterDom()
})

describe('a command row', () => {
  it('asks for no output while it is closed', async () => {
    await render(RUNNING)
    expect(opened).toEqual([])
    expect(host.querySelector('[data-part="terminal"]')).toBeNull()
    await act(async () => root.unmount())
  })

  it('shows the command and streams its output while it is open', async () => {
    await render(RUNNING)
    await toggle()
    expect(opened.map(({ input }) => input)).toEqual([{ sessionId: 'ses-1', callId: 'cal-1' }])
    expect(textOf('command')).toBe('bun run build')
    expect(textOf('note')).toBe('No output yet')
    await act(async () =>
      opened[0]?.handlers.onData({
        epoch: 1,
        source: 'a',
        offset: 0,
        text: '\u001b[32mcompiling\u001b[0m\n',
      }),
    )
    expect(textOf('output')).toBe('compiling')
    await toggle()
    expect(closed).toBe(1)
    await act(async () => root.unmount())
  })

  it('swaps to the recorded output and stops watching when the command ends', async () => {
    await render(RUNNING)
    await toggle()
    await render(ENDED)
    expect(closed).toBe(1)
    expect(textOf('output')).toBe('built in 2s')
    expect(textOf('exit-code')).toBe('Exit code 3')
    await act(async () => root.unmount())
  })

  it('never watches a command that already ended or still waits', async () => {
    await render(ENDED)
    await toggle()
    await render({ ...RUNNING, waiting: true })
    expect(opened).toEqual([])
    expect(textOf('note')).toBe('Waiting to run')
    await act(async () => root.unmount())
  })
})
