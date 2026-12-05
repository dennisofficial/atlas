import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act, type ReactElement } from 'react'

import type { RecordEvent } from '@dltech/atlas-core'
import { answerWaitTextOf } from '@dltech/atlas-plugin-operator/client'

import { ETranscriptKind, type RequestItem } from '@/features/threads/data/transcript-items'

import { OPERATOR_ANSWER_SENDING, OPERATOR_ANSWER_SENT } from '../data/use-operator-request'
import { OperatorRequestDock } from '../operator-request-dock'

const PROMPT = 'Paste the login code from your email'
const ANSWER = 'hunter2'

const SESSION = 'ses_1'

const itemOf = (extra: Partial<RequestItem> = {}): RequestItem => ({
  kind: ETranscriptKind.Request,
  id: 'evt_1',
  text: PROMPT,
  callId: 'call_1',
  prompt: PROMPT,
  state: 'pending',
  ...extra,
})

const eventOf = (n: number, body: Record<string, unknown>): RecordEvent =>
  ({
    ...body,
    seq: n,
    at: '2026-12-05T17:30:00.000Z',
    threadId: 't1',
    id: `e${n}`,
  }) as unknown as RecordEvent

const PARKED = eventOf(1, {
  type: 'tool-parked',
  callId: 'call_1',
  name: 'operator_input',
  request: { kind: 'input', prompt: PROMPT },
})

const POSTED = eventOf(2, {
  type: 'input-posted',
  inboxId: 12,
  kind: 'operator-answer',
  postedAt: '2026-12-05T17:31:00.000Z',
  callId: 'call_1',
})

const dockOf = (
  extra: { events?: readonly RecordEvent[]; sandboxWaking?: boolean } = {},
): ReactElement => (
  <OperatorRequestDock
    sessionId={SESSION}
    request={itemOf()}
    events={extra.events ?? [PARKED]}
    sandboxWaking={extra.sandboxWaking ?? false}
  />
)

type FetchCall = { url: string; init: RequestInit | undefined }

const responseOf = (status: number, body: unknown): Response =>
  ({ ok: status < 400, status, json: async () => body }) as Response

let calls: FetchCall[] = []

type Answer = {
  status: number
  httpStatus?: number
  message?: string
  details?: Record<string, unknown>
}

const tRPCAnswer = (answer: Answer) =>
  answer.status < 400
    ? { result: { data: null } }
    : {
        error: {
          message: answer.message ?? '',
          code: -32603,
          data: {
            code: 'REFUSED',
            httpStatus: answer.httpStatus ?? answer.status,
            ...(answer.details === undefined ? {} : { details: answer.details }),
          },
        },
      }

const stubFetch = (answer: Answer = { status: 200 }) => {
  calls = []
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    calls.push({ url, init })
    if (url === '/api/auth/get-session') return responseOf(200, { session: { token: 'tok_1' } })
    return responseOf(answer.status, tRPCAnswer(answer))
  }) as typeof fetch
}

const stubHeldFetch = () => {
  calls = []
  const held: Array<() => void> = []
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    calls.push({ url, init })
    if (url === '/api/auth/get-session') return responseOf(200, { session: { token: 'tok_1' } })
    await new Promise<void>((resolve) => held.push(resolve))
    return responseOf(200, tRPCAnswer({ status: 200 }))
  }) as typeof fetch
  return {
    release: () =>
      act(async () => {
        for (const resolve of held.splice(0)) resolve()
        await new Promise((resolve) => setTimeout(resolve, 0))
      }),
  }
}

const stubUnreachableFetch = () => {
  calls = []
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    calls.push({ url, init })
    if (url === '/api/auth/get-session') return responseOf(200, { session: { token: 'tok_1' } })
    throw new DOMException('The operation timed out.', 'TimeoutError')
  }) as typeof fetch
}

const answers = () => calls.filter((call) => call.url.endsWith('/v1/trpc/operatorRequests.answer'))
const bodyOf = (call: FetchCall | undefined): unknown => {
  const body = JSON.parse(String(call?.init?.body)) as { atlasB64?: string }
  if (typeof body.atlasB64 !== 'string') return body
  return JSON.parse(Buffer.from(body.atlasB64, 'base64').toString('utf8')) as unknown
}

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
})

afterEach(() => {
  document.body.innerHTML = ''
})

const mount = async (element: ReactElement) => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  await act(async () => {
    createRoot(container).render(element)
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

const mountLive = async () => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const render = async (request: { callId: string; prompt: string } | null) => {
    await act(async () => {
      root.render(
        <div>
          <textarea aria-label="Message Atlas" defaultValue="half-written line" />
          <OperatorRequestDock
            sessionId={SESSION}
            request={request}
            events={[]}
            sandboxWaking={false}
          />
        </div>,
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
  return {
    render,
    composer: () => container.querySelector('textarea[aria-label="Message Atlas"]'),
    unmount: async () => act(async () => root.unmount()),
  }
}

const field = () => document.querySelector('textarea')
const buttonNamed = (name: string) =>
  [...document.body.querySelectorAll('button')].find((button) => button.textContent?.includes(name))

const type = async (text: string) => {
  const input = field()
  if (input === null) throw new Error('no field')
  const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
  await act(async () => {
    setValue?.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const press = (key: string) =>
  act(async () => {
    field()?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
    await new Promise((resolve) => setTimeout(resolve, 0))
  })

const click = (element: Element | null | undefined) =>
  act(async () => {
    element?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    await new Promise((resolve) => setTimeout(resolve, 0))
  })

describe('the operator request dock', () => {
  it('draws nothing when no request is waiting', async () => {
    await mount(
      <OperatorRequestDock sessionId={SESSION} request={null} events={[]} sandboxWaking={false} />,
    )

    expect(document.body.textContent).not.toContain('Atlas needs you')
  })

  it('leaves the composer focused and untouched when a request arrives', async () => {
    const live = await mountLive()
    await live.render(null)
    const composer = live.composer()
    if (composer === null) throw new Error('no composer')
    await act(async () => {
      composer.focus()
      composer.setSelectionRange(4, 9)
    })

    await live.render({ callId: 'call_1', prompt: PROMPT })
    await live.render({ callId: 'call_2', prompt: PROMPT })

    expect(document.activeElement).toBe(composer)
    expect(composer.value).toBe('half-written line')
    expect([composer.selectionStart, composer.selectionEnd]).toEqual([4, 9])
    await live.unmount()
  })

  it('posts exactly the session, the call and the value over trpc', async () => {
    stubFetch()
    await mount(dockOf())
    await type(ANSWER)
    await press('Enter')

    expect(answers()).toHaveLength(1)
    expect(answers()[0]?.init?.method).toBe('POST')
    expect(bodyOf(answers()[0])).toEqual({ sessionId: SESSION, callId: 'call_1', value: ANSWER })
    expect(field()?.value).toBe('')
    expect(document.body.innerHTML).not.toContain(ANSWER)
  })

  it('stays submitting until the transcript settles the request', async () => {
    stubFetch()
    await mount(dockOf())
    await type(ANSWER)
    await press('Enter')

    expect(buttonNamed('Send')?.hasAttribute('disabled')).toBe(true)
    expect(document.body.textContent).toContain(OPERATOR_ANSWER_SENT)
  })

  it('says Sending while the post is in flight and posts a double tap once', async () => {
    const fetchStub = stubHeldFetch()
    await mount(dockOf())
    await type(ANSWER)
    await press('Enter')

    expect(document.body.textContent).toContain(OPERATOR_ANSWER_SENDING)
    expect(buttonNamed('Cancel')?.hasAttribute('disabled')).toBe(true)
    await press('Enter')
    await press('Escape')
    await fetchStub.release()

    expect(answers()).toHaveLength(1)
    expect(document.body.textContent).toContain(OPERATOR_ANSWER_SENT)
  })

  it('labels the cancel while it is in flight and sends it once', async () => {
    const fetchStub = stubHeldFetch()
    await mount(dockOf())
    await click(buttonNamed('Cancel'))

    expect(buttonNamed('Cancelling')?.hasAttribute('disabled')).toBe(true)
    expect(document.body.textContent).toContain(OPERATOR_ANSWER_SENDING)
    await press('Escape')
    await fetchStub.release()

    expect(answers()).toHaveLength(1)
  })

  it('shows the answer received from the log after a remount, with no new post', async () => {
    stubFetch()
    await mount(dockOf({ events: [PARKED, POSTED] }))

    expect(document.body.textContent).toContain(answerWaitTextOf({ sandboxWaking: false }))
    expect(buttonNamed('Send')?.hasAttribute('disabled')).toBe(true)
    expect(buttonNamed('Cancel')?.hasAttribute('disabled')).toBe(true)
    expect(answers()).toHaveLength(0)
  })

  it('names the sandbox wake while a received answer waits for it', async () => {
    stubFetch()
    await mount(dockOf({ events: [PARKED, POSTED], sandboxWaking: true }))

    expect(document.body.textContent).toContain(answerWaitTextOf({ sandboxWaking: true }))
  })

  it('bounds the post with a deadline and shows a failed post on the card', async () => {
    stubUnreachableFetch()
    await mount(dockOf())
    await type(ANSWER)
    await press('Enter')

    expect(answers()[0]?.init?.signal).toBeInstanceOf(AbortSignal)
    expect(document.body.textContent).toContain('the agent host could not be reached')
    expect(field()?.value).toBe(ANSWER)
    expect(buttonNamed('Send')?.hasAttribute('disabled')).toBe(false)
    expect(buttonNamed('Cancel')?.hasAttribute('disabled')).toBe(false)
  })

  it('cancels with the cancel flag', async () => {
    stubFetch()
    await mount(dockOf())
    await click(buttonNamed('Cancel'))

    expect(bodyOf(answers()[0])).toEqual({ sessionId: SESSION, callId: 'call_1', cancel: true })
  })

  it('cancels on Escape', async () => {
    stubFetch()
    await mount(dockOf())
    await type(ANSWER)
    await press('Escape')

    expect(bodyOf(answers()[0])).toEqual({ sessionId: SESSION, callId: 'call_1', cancel: true })
  })

  it('says the host does not know the session instead of echoing the wire code', async () => {
    stubFetch({ status: 404 })
    await mount(dockOf())
    await type(ANSWER)
    await press('Enter')

    expect(document.body.textContent).toContain('this session is unknown to the agent host (404)')
    expect(document.body.textContent).not.toContain('session (404)')
  })

  it('says the host refused the answer instead of echoing a wire code', async () => {
    stubFetch({ status: 400 })
    await mount(dockOf())
    await type(ANSWER)
    await press('Enter')

    expect(document.body.textContent).toContain('the agent host refused the answer (400)')
    expect(document.body.textContent).not.toContain('body (400)')
    await type(ANSWER)
    expect(buttonNamed('Send')?.hasAttribute('disabled')).toBe(false)
  })

  it('shows the reason the host gave for refusing the answer', async () => {
    stubFetch({ status: 409, details: { message: 'the request was already answered' } })
    await mount(dockOf())
    await type(ANSWER)
    await press('Enter')

    expect(document.body.textContent).toContain('the request was already answered')
    expect(document.body.textContent).not.toContain('refused the answer (409)')
  })

  it('falls back to the transport message when the host sent no detail', async () => {
    stubFetch({ status: 400, message: 'the answer arrived without a value' })
    await mount(dockOf())
    await type(ANSWER)
    await press('Enter')

    expect(document.body.textContent).toContain('the answer arrived without a value')
  })

  it('takes the specific reason out of a validation list before the generic message', async () => {
    stubFetch({
      status: 400,
      message: 'the answer was refused (400)',
      details: { message: ['value is too long'] },
    })
    await mount(dockOf())
    await type(ANSWER)
    await press('Enter')

    expect(document.body.textContent).toContain('value is too long')
    expect(document.body.textContent).not.toContain('the answer was refused (400)')
  })

  it('does not render a serialized validation dump', async () => {
    stubFetch({ status: 400, details: { message: ['{"code":"too_big","maximum":65536}'] } })
    await mount(dockOf())
    await type(ANSWER)
    await press('Enter')

    expect(document.body.textContent).toContain('the agent host refused the answer (400)')
    expect(document.body.textContent).not.toContain('too_big')
  })

  it('refuses an answer over the limit locally and keeps it for correction', async () => {
    stubFetch()
    await mount(dockOf())
    const oversized = 'x'.repeat(65_537)
    await type(oversized)
    await press('Enter')

    expect(answers()).toHaveLength(0)
    expect(document.body.textContent).toContain(
      'Your answer is 65,537 characters. The limit is 65,536. Shorten the answer and try again.',
    )
    expect(field()?.value).toHaveLength(65_537)
    expect(buttonNamed('Send')?.hasAttribute('disabled')).toBe(false)
  })

  it('keeps the refused answer so a retry needs no re-paste', async () => {
    stubFetch({ status: 400, details: { message: 'the request was already answered' } })
    await mount(dockOf())
    await type(ANSWER)
    await press('Enter')

    expect(field()?.value).toBe(ANSWER)
    await press('Enter')

    expect(answers()).toHaveLength(2)
    expect(bodyOf(answers()[1])).toEqual({ sessionId: SESSION, callId: 'call_1', value: ANSWER })
  })
})
