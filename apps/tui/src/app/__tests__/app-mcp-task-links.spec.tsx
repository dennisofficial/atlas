import { describe, expect, test, vi } from 'bun:test'

import {
  MCP_TASK_LINK_BROWSER_FAILED,
  MCP_TASK_LINK_DECLINING,
  MCP_TASK_LINK_DECLINE_FAILED,
  MCP_TASK_LINK_OPEN_FAILED,
  MCP_TASK_LINK_OPENED,
  MCP_TASK_LINK_UNOPENED,
} from '@dltech/atlas-client/session'
import { mintEvents } from '@dltech/atlas-client/stream-fixture'
import { EMcpTaskLinkAction, EMcpTaskStatus } from '@dltech/atlas-core'
import type { SessionMcpTask } from '@dltech/atlas-protocol'

import { clearNotice } from '../../ui/notice-store'
import { sidebarWidth } from '../../ui/sidebar-width-store'
import { frameShowing, frameWhen } from '../../ui/__tests__/waiting'
import { teardown } from '../../ui/markdown/__tests__/harness'
import { openSession, SESSION_ID, WITHIN, type Mounted } from './app-next-harness'
import { sessionRowFixture, viewFixture } from './view-fixture'

const TASK: SessionMcpTask = {
  id: 'task-1',
  threadId: 'thread-1',
  toolCallId: 'call-1',
  server: 'cubix-hosts',
  tool: 'check_request',
  status: EMcpTaskStatus.InputRequired,
  startedAt: '2026-12-28T12:00:00.000Z',
}

const LINK = {
  key: 'approval',
  url: 'https://approve.example.org/deploy?id=72&mode=review#details',
  host: 'approve.example.org',
  message: 'Approve \x1b[31mthis\x1b[0m \x1b]0;hidden\x07deploy\x00\x08\x7f.',
  opened: false,
}

const LINKED = { ...TASK, links: [LINK] }
const TARGET = { sessionId: SESSION_ID, taskId: TASK.id, key: LINK.key }
const TITLE = 'Cubix Hosts needs you to open a page'

async function open(args: Parameters<typeof openSession>[0] = {}) {
  const mounted = await openSession(args)
  const client = mounted.client()
  if (client === null) throw new Error('missing client')
  const events = mintEvents({ bodies: [{ type: 'user-said', text: 'Deploy the new build' }] })
  client.pushEvents({ sessionId: SESSION_ID, live: true, events })
  let at = 500
  const show = (mcpTasks: SessionMcpTask[]) => {
    client.pushView({ sessionId: SESSION_ID, view: viewFixture({ at: at++, mcpTasks }) })
  }
  return { setup: mounted.setup, client, show }
}

async function click(args: { setup: Mounted['setup']; label: string }): Promise<void> {
  const frame = await frameShowing({ setup: args.setup, text: args.label, within: WITHIN })
  const rows = frame.split('\n')
  const row = rows.findIndex((line) => line.includes(args.label))
  await args.setup.mockMouse.click((rows[row] ?? '').indexOf(args.label), row)
  await args.setup.flush()
}

describe('an MCP task awaiting a browser visit', () => {
  test('shows plain text and a selectable destination without taking over the composer or Escape', async () => {
    const opened: string[] = []
    const { setup, client, show } = await open({ onOpenUrl: (url) => opened.push(url) })
    try {
      show([LINKED])
      const frame = await frameShowing({ setup, text: TITLE, within: WITHIN })
      expect(frame).toContain(TASK.tool)
      expect(frame).toContain('Approve this deploy.')
      expect(frame).not.toContain('hidden')
      expect(frame).toContain(LINK.host)
      expect(frame).toContain(LINK.url)
      expect(frame).toContain(MCP_TASK_LINK_UNOPENED)
      await setup.mockInput.typeText('Open page or Decline')
      setup.mockInput.pressEnter()
      await frameWhen({ setup, holds: () => client.calls.post.length > 0 })
      expect(client.calls.post[0]?.text).toBe('Open page or Decline')
      setup.mockInput.pressEscape()
      await setup.flush()
      expect(client.calls.answerMcpTask).toEqual([])
      expect(opened).toEqual([])
    } finally {
      await teardown(setup)
    }
  }, 30_000)

  test('opens only on press, accepts the matching task and keeps the link until the view removes it', async () => {
    const opened: string[] = []
    const { setup, client, show } = await open({ onOpenUrl: (url) => opened.push(url) })
    try {
      show([LINKED])
      await click({ setup, label: 'Open page' })
      expect(opened).toEqual([LINK.url])
      expect(client.calls.answerMcpTask).toEqual([{ ...TARGET, action: EMcpTaskLinkAction.Accept }])
      expect(setup.captureCharFrame()).toContain(TITLE)
      show([{ ...TASK, links: [{ ...LINK, opened: true }] }])
      const next = await frameShowing({ setup, text: 'Open again', within: WITHIN })
      expect(next).toContain(MCP_TASK_LINK_OPENED)
      setup.mockInput.pressKey('F7')
      await frameWhen({ setup, holds: () => opened.length === 2 })
      show([TASK])
      const done = await frameWhen({ setup, holds: (frame) => !frame.includes(TITLE) })
      expect(done).not.toContain(LINK.url)
      expect(done).not.toContain('Decline')
      setup.mockInput.pressKey('F8')
      await setup.flush()
      expect(client.calls.answerMcpTask).toHaveLength(2)
    } finally {
      await teardown(setup)
    }
  }, 30_000)

  test('a read-only archive has no card or live shortcuts', async () => {
    const { setup, client, show } = await open()
    try {
      show([LINKED])
      await frameShowing({ setup, text: TITLE, within: WITHIN })
      client.pushRows([sessionRowFixture({ archivedAt: '2026-12-28T12:30:00.000Z' })])
      const frame = await frameShowing({
        setup,
        text: 'Unarchive this conversation',
        within: WITHIN,
      })
      expect(frame).not.toContain(TITLE)
      setup.mockInput.pressKey('F7')
      setup.mockInput.pressKey('F8')
      await setup.flush()
      expect(client.calls.answerMcpTask).toEqual([])
    } finally {
      await teardown(setup)
    }
  }, 30_000)

  test('decline holds both actions until the server removes the link', async () => {
    const { setup, client, show } = await open()
    try {
      show([LINKED])
      await click({ setup, label: 'Decline' })
      await frameShowing({ setup, text: MCP_TASK_LINK_DECLINING, within: WITHIN })
      setup.mockInput.pressKey('F7')
      setup.mockInput.pressKey('F8')
      await setup.flush()
      expect(client.calls.answerMcpTask).toEqual([
        { ...TARGET, action: EMcpTaskLinkAction.Decline },
      ])
    } finally {
      await teardown(setup)
    }
  }, 30_000)

  test('a failed browser launch keeps the address available to copy without accepting', async () => {
    const { setup, client, show } = await open({ onOpenUrl: async () => false })
    const osc = vi.spyOn(setup.renderer, 'isOsc52Supported').mockReturnValue(true)
    const copy = vi.spyOn(setup.renderer, 'copyToClipboardOSC52').mockReturnValue(true)
    try {
      show([LINKED])
      await click({ setup, label: 'Open page' })
      const frame = await frameShowing({
        setup,
        text: MCP_TASK_LINK_BROWSER_FAILED,
        within: WITHIN,
      })
      expect(frame).toContain(LINK.url)
      await click({ setup, label: 'Copy URL' })
      expect(copy).toHaveBeenCalledWith(LINK.url)
      expect(client.calls.answerMcpTask).toEqual([])
    } finally {
      osc.mockRestore()
      copy.mockRestore()
      clearNotice({ key: 'copy' })
      await teardown(setup)
    }
  }, 30_000)

  test('failures surface on the card and release the keyboard actions for retry', async () => {
    const { setup, client, show } = await open()
    const original = client.api.answerMcpTask
    client.api.answerMcpTask = async () => {
      throw new Error('offline')
    }
    try {
      show([LINKED])
      await frameShowing({ setup, text: TITLE, within: WITHIN })
      setup.mockInput.pressKey('F7')
      await frameShowing({ setup, text: MCP_TASK_LINK_OPEN_FAILED, within: WITHIN })
      setup.mockInput.pressKey('F8')
      await frameShowing({ setup, text: MCP_TASK_LINK_DECLINE_FAILED, within: WITHIN })
      client.api.answerMcpTask = original
      setup.mockInput.pressKey('F8')
      await frameShowing({ setup, text: MCP_TASK_LINK_DECLINING, within: WITHIN })
      expect(client.calls.answerMcpTask).toEqual([
        { ...TARGET, action: EMcpTaskLinkAction.Decline },
      ])
    } finally {
      await teardown(setup)
    }
  }, 30_000)

  test.each([80, 140])(
    'wraps the complete URL and shows a long message to its end at %d columns',
    async (width) => {
      const { setup, show } = await open({ width, height: 60 })
      const url = `https://${LINK.host}/deploy?id=72&approval=${'a7Jy2K3Ms5v'.repeat(12)}&next=project%2Falpha#review`
      const message = `${'Review the new API deployment before it goes live. '.repeat(8)}Hidden tail`
      try {
        show([{ ...TASK, links: [{ ...LINK, url, message }] }])
        const frame = await frameShowing({ setup, text: 'f7 Open page', within: WITHIN })
        const text = frame
          .split('\n')
          .map((row) => row.slice(0, width - sidebarWidth()).trim())
          .join('')
        expect(text).toContain('Hidden tail')
        expect(text).toContain('f8 Decline')
        expect(text).toContain(url)
      } finally {
        await teardown(setup)
      }
    },
    30_000,
  )

  test('F6 reads a tall URL to the end while keeping the composer and shortcut targets safe', async () => {
    const { setup, client, show } = await open({ width: 80, height: 24 })
    const url = `https://${LINK.host}/review?approval=${'a7Jy2K3Ms5v'.repeat(24)}#end`
    try {
      show([{ ...TASK, links: [{ ...LINK, url }] }])
      await frameShowing({ setup, text: 'f6 More', within: WITHIN })
      await setup.mockInput.typeText('editing')
      const first = await frameShowing({ setup, text: 'editing', within: WITHIN })
      expect(first).not.toContain('Open page')
      setup.mockInput.pressKey('F7')
      await setup.flush()
      expect(client.calls.answerMcpTask).toEqual([])
      setup.mockInput.pressKey('F6')
      const last = await frameShowing({ setup, text: 'f7 Open page', within: WITHIN })
      expect(last).toContain('#end')
      expect(last).toContain('editing')
    } finally {
      await teardown(setup)
    }
  }, 30_000)

  test('F6 selects a second request without disturbing the first', async () => {
    const { setup, client, show } = await open()
    try {
      show([
        LINKED,
        { ...TASK, id: 'task-2', server: 'linear', links: [{ ...LINK, key: 'second' }] },
      ])
      const frame = await frameShowing({ setup, text: 'Linear needs you', within: WITHIN })
      expect(frame).toContain(TITLE)
      setup.mockInput.pressKey('F6')
      await frameWhen({
        setup,
        holds: (next) => next.indexOf('f7 Open page') > next.indexOf('Linear needs you'),
      })
      setup.mockInput.pressKey('F8')
      const declined = await frameShowing({ setup, text: MCP_TASK_LINK_DECLINING, within: WITHIN })
      expect(declined).toContain('Decline')
      expect(client.calls.answerMcpTask).toEqual([
        {
          sessionId: SESSION_ID,
          taskId: 'task-2',
          key: 'second',
          action: EMcpTaskLinkAction.Decline,
        },
      ])
    } finally {
      await teardown(setup)
    }
  }, 30_000)
})
