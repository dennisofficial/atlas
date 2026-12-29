import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

import { trpcBodyOf } from '@dltech/atlas-api-router/testing'
import {
  MCP_TASK_LINK_DECLINE_FAILED,
  MCP_TASK_LINK_DECLINING,
  MCP_TASK_LINK_OPEN_FAILED,
  MCP_TASK_LINK_OPENED,
  MCP_TASK_LINK_UNOPENED,
  type McpTaskLinkApi,
} from '@dltech/atlas-client/session'
import { EMcpTaskLinkAction, EMcpTaskStatus } from '@dltech/atlas-core'
import type { SessionAnswerMcpTaskOutput, SessionMcpTask } from '@dltech/atlas-protocol'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { McpTaskLinkDock } from '../mcp-task-link-dock'
import { OperatorRequestDock, SessionRequestStack } from '../operator-request-dock'
import { paneValueFixture } from '../panel/__tests__/fixture'
import { SessionPaneProvider } from '../panel/pane-value'

const LINK = {
  key: 'approval',
  host: 'accounts.example.com',
  url: 'https://accounts.example.com/approval?id=14&team=atlas#review',
  message: 'Approve the change.\n[Read more](https://example.com) <img src="https://example.com">',
  opened: false,
}

const taskOf = (overrides: Partial<SessionMcpTask> = {}): SessionMcpTask => ({
  id: 'task-1',
  threadId: 'thread-1',
  toolCallId: 'call-1',
  server: 'cubix-hosts',
  tool: 'check_request',
  status: EMcpTaskStatus.InputRequired,
  startedAt: '2026-12-28T15:01:46.000Z',
  links: [LINK],
  ...overrides,
})

const answer = { sessionId: 'ses-1', taskId: 'task-1', key: LINK.key }

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(() => unregisterDom())

const cleanup: Array<() => void> = []

afterEach(async () => {
  for (const dispose of cleanup.splice(0)) await act(async () => dispose())
})

const mount = async ({
  api,
  readOnly = false,
  tasks = [taskOf()],
}: {
  api?: McpTaskLinkApi
  readOnly?: boolean
  tasks?: SessionMcpTask[]
} = {}) => {
  const container = document.createElement('div')
  const root = createRoot(container)
  cleanup.push(() => root.unmount())
  const render = (rows: SessionMcpTask[] | undefined) =>
    act(async () =>
      root.render(
        <SessionPaneProvider value={paneValueFixture({ readOnly })}>
          <McpTaskLinkDock api={api} tasks={rows} />
        </SessionPaneProvider>,
      ),
    )
  await render(tasks)
  const decline = () => container.querySelector('button')
  const open = () => container.querySelector('a')
  const clickLink = async (button = 0) => {
    const event = new MouseEvent(button === 0 ? 'click' : 'auxclick', {
      bubbles: true,
      cancelable: true,
      button,
    })
    let prevented = true
    const handleNavigate = (event: Event) => {
      prevented = event.defaultPrevented
      event.preventDefault()
    }
    container.addEventListener(event.type, handleNavigate, { once: true })
    await act(async () => {
      open()?.dispatchEvent(event)
    })
    expect(prevented).toBe(false)
  }
  return { container, render, decline, open, clickLink }
}

describe('MCP task link dock', () => {
  it('names the server and tool, keeps the message plain and shows the destination before consent', async () => {
    const { container, open, decline } = await mount()
    expect(container.textContent).toContain('Cubix Hosts needs you to open a page')
    expect(container.textContent).toContain('check_request')
    expect(container.textContent).toContain(LINK.message)
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelectorAll('a')).toHaveLength(1)
    expect(container.querySelector('strong')?.textContent).toBe(LINK.host)
    expect(container.textContent).toContain(LINK.url)
    expect(container.textContent).toContain(MCP_TASK_LINK_UNOPENED)
    expect(open()?.textContent).toBe('Open page')
    expect(open()?.getAttribute('target')).toBe('_blank')
    expect(open()?.getAttribute('rel')).toBe('noopener noreferrer')
    expect(open()?.getAttribute('href')).toBe(LINK.url)
    expect(decline()?.textContent).toBe('Decline')
  })

  it('accepts only on click over tRPC and stays usable until the link disappears', async () => {
    const previous = globalThis.fetch
    cleanup.push(() => {
      globalThis.fetch = previous
    })
    const calls: { url: string; method: string | undefined; input: unknown }[] = []
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input)
      calls.push({ url, method: init?.method, input: trpcBodyOf(String(init?.body ?? '')) })
      return Response.json({ result: { data: { answered: true } } })
    }) as typeof fetch
    const { container, decline, open, clickLink, render } = await mount()
    expect(calls).toEqual([])
    await clickLink()
    expect(calls).toEqual([
      {
        url: expect.stringMatching(/\/v1\/trpc\/sessions\.answerMcpTask$/),
        method: 'POST',
        input: { ...answer, action: EMcpTaskLinkAction.Accept },
      },
    ])
    expect(open()?.href).toBe(LINK.url)
    expect(decline()?.disabled).toBe(false)
    await render([taskOf({ links: [{ ...LINK, opened: true }] })])
    expect(open()?.textContent).toBe('Open again')
    expect(container.textContent).toContain(MCP_TASK_LINK_OPENED)
    expect(container.querySelector('[role="alert"]')).toBeNull()
    await clickLink()
    expect(calls).toHaveLength(2)
    await render([taskOf({ links: undefined })])
    expect(container.childElementCount).toBe(0)
  })

  it('accepts a middle click but not a right click or Escape', async () => {
    const answerMcpTask = mock(async () => ({ answered: true }))
    const { clickLink, decline } = await mount({ api: { answerMcpTask } })
    await act(async () => {
      decline()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    await clickLink(2)
    expect(answerMcpTask).not.toHaveBeenCalled()
    await clickLink(1)
    expect(answerMcpTask).toHaveBeenCalledTimes(1)
    expect(answerMcpTask).toHaveBeenCalledWith({ ...answer, action: EMcpTaskLinkAction.Accept })
  })

  it('leaves navigation intact and shows a retryable error when accept fails', async () => {
    const answerMcpTask = mock(async () => ({ answered: true })).mockRejectedValueOnce(
      new Error('offline'),
    )
    const { container, clickLink, decline } = await mount({ api: { answerMcpTask } })
    await clickLink()
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(MCP_TASK_LINK_OPEN_FAILED)
    expect(decline()?.disabled).toBe(false)
    await clickLink()
    expect(container.querySelector('[role="alert"]')).toBeNull()
  })

  it('holds both actions through a decline, even when an earlier accept finishes late', async () => {
    const accepting = Promise.withResolvers<SessionAnswerMcpTaskOutput>()
    const declining = Promise.withResolvers<SessionAnswerMcpTaskOutput>()
    const answerMcpTask = mock(() => declining.promise).mockReturnValueOnce(accepting.promise)
    const { container, open, decline, clickLink, render } = await mount({ api: { answerMcpTask } })
    await clickLink()
    await act(async () => decline()?.click())
    expect(answerMcpTask).toHaveBeenLastCalledWith({
      ...answer,
      action: EMcpTaskLinkAction.Decline,
    })
    expect(container.querySelectorAll('button:disabled')).toHaveLength(2)
    expect(decline()?.textContent).toBe(MCP_TASK_LINK_DECLINING)
    expect(open()).toBeNull()
    await act(async () => accepting.resolve({ answered: true }))
    expect(decline()?.disabled).toBe(true)
    await act(async () => declining.resolve({ answered: true }))
    expect(container.querySelectorAll('button:disabled')).toHaveLength(2)
    await render([taskOf({ links: [{ ...LINK, key: 'replacement' }] })])
    expect(decline()?.disabled).toBe(false)
    expect(open()?.href).toBe(LINK.url)
  })

  it('shows a failed decline and frees both actions for a retry', async () => {
    const answerMcpTask = mock(async () => ({ answered: true })).mockRejectedValueOnce(
      new Error('offline'),
    )
    const { container, decline, open } = await mount({ api: { answerMcpTask } })
    await act(async () => decline()?.click())
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      MCP_TASK_LINK_DECLINE_FAILED,
    )
    expect(decline()?.disabled).toBe(false)
    expect(open()?.href).toBe(LINK.url)
    await act(async () => decline()?.click())
    expect(container.querySelector('[role="alert"]')).toBeNull()
    expect(decline()?.disabled).toBe(true)
  })

  it.each([
    ['two tasks', [taskOf(), taskOf({ id: 'task-2', server: 'posthog' })], 'PostHog'],
    [
      'one task',
      [taskOf({ links: [LINK, { ...LINK, key: 'second', message: 'Sign in to Dropbox' }] })],
      'Sign in to Dropbox',
    ],
  ])(
    'keeps the actions independent when two links of %s are waiting',
    async (_name, tasks, left) => {
      const { container, decline } = await mount({
        tasks,
        api: { answerMcpTask: async () => ({ answered: true }) },
      })
      expect(container.querySelectorAll('[role="group"]')).toHaveLength(2)
      expect(container.querySelectorAll('a')).toHaveLength(2)
      await act(async () => decline()?.click())
      expect(container.querySelectorAll('a')).toHaveLength(1)
      expect(container.querySelector('a')?.closest('[role="group"]')?.textContent).toContain(left)
    },
  )

  it('shows nothing without a waiting link, including an older view with no tasks field', async () => {
    const { container, render } = await mount({ tasks: [taskOf({ links: undefined })] })
    expect(container.childElementCount).toBe(0)
    await render(undefined)
    expect(container.childElementCount).toBe(0)
  })

  it('leaves operator input and composer focus intact as links come and go', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    cleanup.push(() => {
      root.unmount()
      container.remove()
    })
    const render = (tasks: SessionMcpTask[]) =>
      act(async () =>
        root.render(
          <SessionPaneProvider value={paneValueFixture()}>
            <SessionRequestStack>
              <OperatorRequestDock
                sessionId="ses-1"
                request={{ callId: 'call-2', prompt: 'Paste the login code' }}
                events={[]}
                sandboxWaking={false}
              />
              <McpTaskLinkDock tasks={tasks} />
            </SessionRequestStack>
            <textarea aria-label="Composer" defaultValue="Work in progress" />
          </SessionPaneProvider>,
        ),
      )
    await render([])
    const input = container.querySelector('textarea')
    const composer = container.querySelector<HTMLTextAreaElement>('[aria-label="Composer"]')
    if (!input || !composer) throw new Error('Missing composer or operator input')
    composer.focus()
    composer.setSelectionRange(0, 4)
    await render([taskOf()])
    expect(container.querySelector('a')?.href).toBe(LINK.url)
    expect(container.querySelector('textarea')).toBe(input)
    expect(document.activeElement).toBe(composer)
    await render([])
    expect(container.querySelector('a')).toBeNull()
    expect(container.querySelector('textarea')).toBe(input)
    expect(document.activeElement).toBe(composer)
    expect([composer.selectionStart, composer.selectionEnd]).toEqual([0, 4])
  })

  it('shows nothing on a read-only pane', async () => {
    const { container } = await mount({ readOnly: true })
    expect(container.childElementCount).toBe(0)
  })
})
