import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'

import { EMcpTaskStatus } from '@dltech/atlas-core'
import type { SessionMcpTask, SessionStopMcpTaskOutput } from '@dltech/atlas-protocol'
import { sessionViewModelOf, type McpTaskStopApi } from '@dltech/atlas-session-details'
import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

import { HeaderShells } from '../../shell-tails'
import { SessionMcpTasksSection } from '../details/mcp-tasks-section'
import { SessionPaneProvider } from '../pane-value'
import { STORY_VIEW } from '../session-file-viewer.story-fixtures'
import { paneValueFixture, shellRowFixture } from './fixture'

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(() => unregisterDom())

const mounted: Array<() => void> = []

afterEach(async () => {
  for (const unmount of mounted.splice(0)) await act(async () => unmount())
})

const taskOf = (overrides: Partial<SessionMcpTask> = {}): SessionMcpTask => ({
  id: 'task-1',
  toolCallId: 'c1',
  threadId: 'thread-1',
  server: 'cubix-hosts',
  tool: 'check_request',
  status: EMcpTaskStatus.Working,
  statusMessage: 'Waiting for approval',
  startedAt: new Date(Date.now() - 134_000).toISOString(),
  ...overrides,
})

const mountTasks = async (args: { tasks: SessionMcpTask[]; api?: McpTaskStopApi }) => {
  const container = document.createElement('div')
  const root = createRoot(container)
  mounted.push(() => root.unmount())
  const render = (mcpTasks: SessionMcpTask[]) => {
    const view = sessionViewModelOf({ ...STORY_VIEW, mcpTasks })
    return act(async () =>
      root.render(
        <SessionPaneProvider value={paneValueFixture({ view })}>
          <SessionMcpTasksSection api={args.api} />
        </SessionPaneProvider>,
      ),
    )
  }
  await render(args.tasks)
  const stopButton = (taskId: string) => {
    const button = container.querySelector<HTMLButtonElement>(`[data-mcp-task-stop="${taskId}"]`)
    if (button === null) throw new Error(`Missing Stop button for ${taskId}`)
    return button
  }
  return { container, render, stopButton }
}

describe('SessionMcpTasksSection', () => {
  it('shows the server, tool, status, elapsed time and a named Stop button without hover', async () => {
    const { container, stopButton } = await mountTasks({ tasks: [taskOf()] })
    expect(container.textContent).toContain('Cubix Hosts')
    expect(container.textContent).toContain('check_request')
    expect(container.textContent).toContain('Waiting for approval')
    expect(container.querySelector('[data-row-trailing]')?.textContent).toMatch(/^2m 1\ds$/)
    expect(container.querySelector('[data-row-actions]')?.classList.contains('hidden')).toBe(false)
    expect(stopButton('task-1').getAttribute('aria-label')).toBe(
      'Stop check_request on Cubix Hosts',
    )
  })

  it('keeps the full tool and server text available when truncated and does not invent a status', async () => {
    const tool = 'very_long_tool_'.repeat(15)
    const statusMessage = 'Waiting for approval. '.repeat(12)
    const { container, render } = await mountTasks({ tasks: [taskOf({ tool, statusMessage })] })
    const titles = Array.from(container.querySelectorAll('[title]'), (node) =>
      node.getAttribute('title'),
    )
    expect(titles).toContain(tool)
    expect(titles).toContain(statusMessage)
    await render([taskOf({ statusMessage: undefined })])
    expect(container.textContent).not.toContain('Waiting')
    expect(container.textContent).not.toContain('Working')
  })

  it.each([true, false])(
    'keeps Stopping… until the frame removes the task after stopped=%s',
    async (stopped) => {
      const response = Promise.withResolvers<SessionStopMcpTaskOutput>()
      const stopMcpTask = mock(() => response.promise)
      const { container, stopButton, render } = await mountTasks({
        tasks: [taskOf()],
        api: { stopMcpTask },
      })
      const stop = stopButton('task-1')
      await act(async () => stop.click())
      expect(container.textContent).toContain('Stopping…')
      expect(stop.disabled).toBe(true)
      expect(stop.getAttribute('aria-busy')).toBe('true')
      await act(async () => stop.click())
      expect(stopMcpTask).toHaveBeenCalledTimes(1)
      expect(stopMcpTask).toHaveBeenCalledWith({ sessionId: 'ses-1', taskId: 'task-1' })
      await act(async () => response.resolve({ stopped }))
      await render([taskOf({ statusMessage: 'Still working' })])
      expect(container.textContent).toContain('Stopping…')
      expect(stop.disabled).toBe(true)
      await render([])
      expect(container.textContent).toBe('')
    },
  )

  it('reports a failure on that task and lets the operator retry', async () => {
    const stopMcpTask = mock(async () => ({ stopped: true })).mockRejectedValueOnce(
      new Error('offline'),
    )
    const { container, stopButton } = await mountTasks({
      tasks: [taskOf(), taskOf({ id: 'task-2' })],
      api: { stopMcpTask },
    })
    await act(async () => stopButton('task-2').click())
    expect(container.querySelector('[role="alert"]')?.textContent).toBe("Couldn't stop. Try again.")
    expect(stopButton('task-2').disabled).toBe(false)
    await act(async () => stopButton('task-2').click())
    expect(container.querySelector('[role="alert"]')).toBeNull()
    expect(stopButton('task-2').disabled).toBe(true)
    expect(stopButton('task-1').disabled).toBe(false)
  })

  it('folds many tasks like Background without forgetting a stop in the folded rows', async () => {
    const tasks = Array.from({ length: 12 }, (_, index) => taskOf({ id: `task-${index}` }))
    const { container, stopButton } = await mountTasks({
      tasks,
      api: { stopMcpTask: async () => ({ stopped: true }) },
    })
    expect(container.querySelectorAll('[data-pane-row]')).toHaveLength(3)
    const toggle = container.querySelector<HTMLButtonElement>('button[aria-expanded]')
    if (toggle === null) throw new Error('Missing Show all button')
    expect(toggle.textContent).toBe('Show all (12)')
    await act(async () => toggle.click())
    expect(container.querySelectorAll('[data-pane-row]')).toHaveLength(12)
    await act(async () => stopButton('task-5').click())
    await act(async () => toggle.click())
    await act(async () => toggle.click())
    expect(stopButton('task-5').disabled).toBe(true)
  })

  it('does not offer Stop on a read-only session', () => {
    const view = sessionViewModelOf({ ...STORY_VIEW, mcpTasks: [taskOf()] })
    const html = renderToStaticMarkup(
      <SessionPaneProvider value={paneValueFixture({ view, readOnly: true })}>
        <SessionMcpTasksSection />
      </SessionPaneProvider>,
    )
    expect(html).toContain('Waiting for approval')
    expect(html).not.toContain('data-mcp-task-stop')
  })

  it('leaves the session header shell count and label alone', () => {
    const view = sessionViewModelOf({
      ...STORY_VIEW,
      pluginViews: { shells: [shellRowFixture()] },
      mcpTasks: [taskOf()],
    })
    const html = renderToStaticMarkup(<HeaderShells shells={view.shells} tails={{}} />)
    expect(html).toContain('aria-label="Running shells: 1"')
    expect(html).toContain('title="dev server"')
    expect(html).not.toContain('check_request')
  })
})
