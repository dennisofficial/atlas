import {
  MCP_TASK_LINK_BROWSER_FAILED,
  MCP_TASK_LINK_DECLINE_FAILED,
  MCP_TASK_LINK_OPEN_FAILED,
  MCP_TASK_LINK_OPENED,
  MCP_TASK_LINK_UNOPENED,
} from '@dltech/atlas-client/session'
import { EMcpTaskLinkAction, EMcpTaskStatus } from '@dltech/atlas-core'
import type { SessionAnswerMcpTaskInput, SessionMcpTask } from '@dltech/atlas-protocol'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'

import { lucideNativeMock, reactNativeMock, uiNativeMock } from '../../__tests__/react-native-mock'

const openURL = mock(async (_url: string) => true)
const mutate = mock(async (_input: SessionAnswerMcpTaskInput) => ({ answered: true }))
const api = { sessions: { answerMcpTask: { mutate } } }

mock.module('../../../auth/auth-provider', () => ({ useAuth: () => ({ api }) }))
mock.module('../../../layout/use-keyboard', () => ({ useKeyboard: () => ({ inset: 0 }) }))
mock.module('react-native', () => ({ ...reactNativeMock(), Linking: { openURL } }))
mock.module('lucide-react-native', lucideNativeMock)
mock.module('@dltech/atlas-ui-native', uiNativeMock)

const { McpTaskLinkDock } = await import('../mcp-task-link-dock')

const link = {
  key: 'confirm_1',
  url: `https://example.com/approve?node=${'a'.repeat(180)}&region=eu`,
  host: 'example.com',
  message: 'Approve [this change](https://other.example) to **production**',
  opened: false,
}
const task: SessionMcpTask = {
  id: 'task_1',
  threadId: 'thread_1',
  toolCallId: 'call_1',
  server: 'posthog',
  tool: 'create_node',
  status: EMcpTaskStatus.InputRequired,
  startedAt: '2026-12-28T10:00:00.000Z',
  links: [link],
}
const answer = { sessionId: 'ses_1', taskId: task.id, key: link.key }
const openLabel = 'Open page, PostHog'
const declineLabel = 'Decline, PostHog'

const mounted = async (tasks: SessionMcpTask[] = [task]) => {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  const root = createRoot(host)
  const render = async (tasks: SessionMcpTask[]) => {
    await act(async () => root.render(<McpTaskLinkDock sessionId="ses_1" tasks={tasks} />))
  }
  const button = (label: string) => {
    const found = host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
    if (!found) throw new Error(`No ${label} button`)
    return found
  }
  await render(tasks)
  return {
    host,
    render,
    button,
    press: async (label: string) => act(async () => button(label).click()),
    error: () => host.querySelector('[data-tone="destructive"]')?.textContent,
    unmount: async () => act(async () => root.unmount()),
  }
}

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})
afterAll(async () => {
  await GlobalRegistrator.unregister()
})
beforeEach(() => {
  mutate.mockClear()
  openURL.mockClear()
})

describe('McpTaskLinkDock and useMcpTaskLink', () => {
  it('shows the request verbatim and the complete, copyable destination without opening it', async () => {
    const dock = await mounted()
    const { host } = dock
    expect(host.textContent).toContain('PostHog needs you to open a page')
    expect(host.textContent).toContain(task.tool)
    expect(host.textContent).toContain(link.message)
    expect(host.querySelector('a')).toBeNull()
    expect([...host.querySelectorAll('span')].map((item) => item.textContent)).toContain(link.host)
    expect(host.querySelector('[data-selectable="true"]')?.textContent).toBe(link.url)
    expect(host.textContent).toContain(MCP_TASK_LINK_UNOPENED)
    expect(openURL).not.toHaveBeenCalled()
    expect(mutate).not.toHaveBeenCalled()
    await dock.unmount()
  })

  it('only accepts after handoff to the browser and allows reopening until the link leaves the view', async () => {
    const browser = Promise.withResolvers<boolean>()
    openURL.mockReturnValueOnce(browser.promise)
    const dock = await mounted()
    await dock.press(openLabel)
    expect(openURL).toHaveBeenCalledWith(link.url)
    expect(mutate).not.toHaveBeenCalled()
    await act(async () => browser.resolve(true))
    expect(mutate).toHaveBeenCalledWith({ ...answer, action: EMcpTaskLinkAction.Accept })
    expect(dock.button(openLabel).disabled).toBe(false)
    await dock.render([{ ...task, links: [{ ...link, opened: true }] }])
    expect(dock.host.textContent).toContain(MCP_TASK_LINK_OPENED)
    await dock.press('Open again, PostHog')
    expect(openURL).toHaveBeenCalledTimes(2)
    await dock.render([{ ...task, links: undefined }])
    expect(dock.host.childElementCount).toBe(0)
    await dock.unmount()
  })

  it('does not accept a failed browser handoff and lets the operator retry', async () => {
    openURL.mockRejectedValueOnce(new Error('unavailable'))
    const dock = await mounted()
    await dock.press(openLabel)
    expect(dock.error()).toBe(MCP_TASK_LINK_BROWSER_FAILED)
    expect(mutate).not.toHaveBeenCalled()
    await dock.press(openLabel)
    expect(dock.error()).toBeUndefined()
    expect(mutate).toHaveBeenCalledTimes(1)
    await dock.unmount()
  })

  it('still opens the page when the accept fails', async () => {
    mutate.mockRejectedValueOnce(new Error('offline'))
    const dock = await mounted()
    await dock.press(openLabel)
    expect(openURL).toHaveBeenCalledWith(link.url)
    expect(dock.error()).toBe(MCP_TASK_LINK_OPEN_FAILED)
    expect(dock.button(openLabel).disabled).toBe(false)
    expect(dock.button(declineLabel).disabled).toBe(false)
    await dock.unmount()
  })

  it('keeps Decline usable after the browser opens and ignores an older accept result', async () => {
    const pending = Promise.withResolvers<{ answered: boolean }>()
    mutate.mockReturnValueOnce(pending.promise)
    const dock = await mounted()
    await dock.press(openLabel)
    expect(dock.button(declineLabel).disabled).toBe(false)
    await dock.press(declineLabel)
    await act(async () => pending.reject(new Error('offline')))
    expect(dock.error()).toBeUndefined()
    expect(dock.button(openLabel).disabled).toBe(true)
    await dock.unmount()
  })

  it('holds only the declining card until its link is removed', async () => {
    const pending = Promise.withResolvers<{ answered: boolean }>()
    mutate.mockReturnValueOnce(pending.promise)
    const dock = await mounted([task, { ...task, id: 'task_2', server: 'linear' }])
    await dock.press(declineLabel)
    expect(mutate).toHaveBeenCalledWith({ ...answer, action: EMcpTaskLinkAction.Decline })
    expect(openURL).not.toHaveBeenCalled()
    expect(dock.button('Declining…, PostHog').disabled).toBe(true)
    expect(dock.button(openLabel).disabled).toBe(true)
    expect(dock.button('Open page, Linear').disabled).toBe(false)
    await act(async () => pending.resolve({ answered: true }))
    expect(dock.button(openLabel).disabled).toBe(true)
    await dock.render([{ ...task, links: [{ ...link, key: 'confirm_2' }] }])
    expect(dock.button(openLabel).disabled).toBe(false)
    await dock.unmount()
  })

  it('frees both buttons after a decline failure', async () => {
    mutate.mockRejectedValueOnce(new Error('offline'))
    const dock = await mounted()
    await dock.press(declineLabel)
    expect(dock.error()).toBe(MCP_TASK_LINK_DECLINE_FAILED)
    expect(dock.button(openLabel).disabled).toBe(false)
    expect(dock.button(declineLabel).disabled).toBe(false)
    await dock.unmount()
  })
})
