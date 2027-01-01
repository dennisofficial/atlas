import { hostViewsOf } from '@dltech/atlas-plugin-sdk'
import { podLogOf } from '@dltech/atlas-plugin-sdk/testing'
import { describe, expect, it } from 'bun:test'

import {
  EContentAccess,
  EPathForm,
  EPathPresence,
  MAX_MESSAGE_UPLOADS,
  toThreadId,
  type ActiveWorktree,
} from '@dltech/atlas-core'
import {
  EMPTY_ANALYTICS,
  EMPTY_CLASSIFIER,
  EMPTY_CREW,
  EMPTY_MCP_CONTROL,
  EMPTY_MESSAGES,
  EMPTY_POD_RESOURCES,
  EMPTY_ROUTINES,
  EMPTY_BACKLOG,
  EMPTY_SESSIONS,
  EMPTY_ARTIFACTS,
  EMPTY_SUBSCRIPTIONS,
  EMPTY_WORKTREES,
  UNVERSIONED_SETTINGS,
  type MessageSent,
  type PluginPodContext,
  type PodMessages,
} from '@dltech/atlas-plugin-sdk'

import { sessionsPod } from '..'

type Call = { method: string; args: unknown }

const fakeMessages = (sent: MessageSent) => {
  const calls: Call[] = []
  const port: PodMessages = {
    send: async (sendArgs) => {
      calls.push({ method: 'send', args: sendArgs })
      return sent
    },
  }
  return { port, calls }
}

const rig = (messages: PodMessages = EMPTY_MESSAGES) => {
  const ctx: PluginPodContext = {
    sessionId: 's1',
    sessions: EMPTY_SESSIONS,
    resources: EMPTY_POD_RESOURCES,
    crew: EMPTY_CREW,
    messages,
    classifier: EMPTY_CLASSIFIER,
    analytics: EMPTY_ANALYTICS,
    worktrees: EMPTY_WORKTREES,
    notify: async () => undefined,
    control: {
      settingsVersions: async () => UNVERSIONED_SETTINGS,
      exposePort: async () => {
        throw new Error('this rig exposes no port')
      },
      mcp: EMPTY_MCP_CONTROL,
      gateway: { apiKey: async () => undefined, imageModel: async () => undefined },
      routines: EMPTY_ROUTINES,
      backlog: EMPTY_BACKLOG,
      subscriptions: EMPTY_SUBSCRIPTIONS,
      artifacts: EMPTY_ARTIFACTS,
      memory: {
        list: async () => ({ project: null, group: null, memories: [] }),
        read: async () => null,
        write: async () => {
          throw new Error('this rig writes no memory')
        },
        edit: async () => {
          throw new Error('this rig edits no memory')
        },
        delete: async () => false,
      },
    },
    append: async () => undefined,
    ...podLogOf({ views: hostViewsOf({ hostViews: [], resources: [] }), events: () => [] }),
    call: async () => {
      throw new Error('this rig calls no daemon')
    },
    live: () => undefined,
    onDaemonEvent: () => () => undefined,
    log: () => undefined,
  }
  return { ctx }
}

const invoke = async (args: {
  ctx: PluginPodContext
  input: unknown
  projectDirectory?: string
  activeWorktree?: ActiveWorktree
}) => {
  const tool = sessionsPod.tools?.(args.ctx).find((candidate) => candidate.name === 'send_message')
  if (tool === undefined) throw new Error('no send_message tool')
  return tool.invoke({
    input: args.input,
    signal: new AbortController().signal,
    idempotencyKey: 'k',
    projectDirectory: args.projectDirectory ?? '/work',
    ...(args.activeWorktree === undefined ? {} : { activeWorktree: args.activeWorktree }),
    threadId: toThreadId('t1'),
  })
}

const textOf = (outcome: Awaited<ReturnType<typeof invoke>>): string =>
  outcome.ok ? outcome.modelText : outcome.reason

describe('send_message', () => {
  it('sends to the address and says the message was sent', async () => {
    const messages = fakeMessages({ delivered: true, to: 'p1', queued: false })
    const { ctx } = rig(messages.port)
    const outcome = await invoke({ ctx, input: { to: 'p1', text: 'hello' } })

    expect(messages.calls).toEqual([{ method: 'send', args: { to: 'p1', text: 'hello' } }])
    expect(outcome.ok && outcome.output).toEqual({ to: 'p1', queued: false })
    expect(textOf(outcome)).toBe('Sent to p1.')
  })

  it('names the receiver beside its id when the address has a name', async () => {
    const messages = fakeMessages({
      delivered: true,
      to: 'p1',
      name: 'Lexer rewrite',
      queued: false,
    })
    const { ctx } = rig(messages.port)
    const outcome = await invoke({ ctx, input: { to: 'p1', text: 'hello' } })

    expect(outcome.ok && outcome.output).toEqual({ to: 'p1', name: 'Lexer rewrite', queued: false })
    expect(textOf(outcome)).toBe('Sent to Lexer rewrite (p1).')
  })

  it('says a busy receiver reads the message after its current step', async () => {
    const messages = fakeMessages({ delivered: true, to: 'a1', queued: true })
    const { ctx } = rig(messages.port)
    const outcome = await invoke({ ctx, input: { to: 'a1', text: 'more' } })

    expect(textOf(outcome)).toBe(
      'Sent to a1. It is busy, so it reads the message after its current step.',
    )
  })

  it('turns a refusal into the tool reason and keeps the find-ids hint', async () => {
    const reason =
      'no agent or session nope. Find ids with agent_list, list_sessions or list_teammates.'
    const messages = fakeMessages({ refused: reason })
    const { ctx } = rig(messages.port)
    const outcome = await invoke({ ctx, input: { to: 'nope', text: 'hello' } })

    expect(outcome).toEqual({ ok: false, reason })
  })

  it('sends the named files with the message', async () => {
    const messages = fakeMessages({ delivered: true, to: 'p1', queued: false })
    const { ctx } = rig(messages.port)
    const outcome = await invoke({
      ctx,
      input: { to: 'p1', text: 'the shots are in', files: ['shot.png', 'notes.md'] },
    })

    expect(messages.calls).toEqual([
      {
        method: 'send',
        args: { to: 'p1', text: 'the shots are in', files: ['/work/shot.png', '/work/notes.md'] },
      },
    ])
    expect(outcome.ok && outcome.output).toEqual({ to: 'p1', queued: false, files: 2 })
    expect(textOf(outcome)).toBe('Sent to p1. It carries 2 files.')
  })

  it('resolves a relative file against the project directory, which the daemon does not', async () => {
    const messages = fakeMessages({ delivered: true, to: 'p1', queued: false })
    const { ctx } = rig(messages.port)
    await invoke({
      ctx,
      input: { to: 'p1', text: 'the report', files: ['report.pdf'] },
      projectDirectory: '/repo/.atlas/worktrees/feature',
    })

    expect(messages.calls).toEqual([
      {
        method: 'send',
        args: {
          to: 'p1',
          text: 'the report',
          files: ['/repo/.atlas/worktrees/feature/report.pdf'],
        },
      },
    ])
  })

  it('resolves a relative file against the active worktree', async () => {
    const messages = fakeMessages({ delivered: true, to: 'p1', queued: false })
    const { ctx } = rig(messages.port)
    await invoke({
      ctx,
      input: { to: 'p1', text: 'the shots', files: ['shots/a.png', './b.png'] },
      projectDirectory: '/repo',
      activeWorktree: {
        path: '/repo/.atlas/worktrees/feature',
        branch: 'me/x',
        base: undefined,
        adopted: false,
      },
    })

    expect(messages.calls).toEqual([
      {
        method: 'send',
        args: {
          to: 'p1',
          text: 'the shots',
          files: [
            '/repo/.atlas/worktrees/feature/shots/a.png',
            '/repo/.atlas/worktrees/feature/b.png',
          ],
        },
      },
    ])
  })

  it('keeps an absolute file as the caller named it', async () => {
    const messages = fakeMessages({ delivered: true, to: 'p1', queued: false })
    const { ctx } = rig(messages.port)
    await invoke({
      ctx,
      input: { to: 'p1', text: 'the shot', files: ['/tmp/shot.png'] },
      projectDirectory: '/repo',
    })

    expect(messages.calls).toEqual([
      { method: 'send', args: { to: 'p1', text: 'the shot', files: ['/tmp/shot.png'] } },
    ])
  })

  it('says a busy receiver reads the files after its current step', async () => {
    const messages = fakeMessages({ delivered: true, to: 'a1', queued: true })
    const { ctx } = rig(messages.port)
    const outcome = await invoke({ ctx, input: { to: 'a1', text: 'look', files: ['a.log'] } })

    expect(textOf(outcome)).toBe(
      'Sent to a1. It carries 1 file. It is busy, so it reads the message after its current step.',
    )
  })

  it('turns a refusal of the files into the tool reason', async () => {
    const messages = fakeMessages({ refused: 'shot.png is over the 100 MiB limit' })
    const { ctx } = rig(messages.port)
    const outcome = await invoke({
      ctx,
      input: { to: 'p1', text: 'look', files: ['shot.png'] },
    })

    expect(outcome).toEqual({ ok: false, reason: 'shot.png is over the 100 MiB limit' })
  })

  it('declares the files as paths it reads, and refuses an empty name or too many', () => {
    const { ctx } = rig()
    const tool = sessionsPod.tools?.(ctx).find((candidate) => candidate.name === 'send_message')
    if (tool === undefined) throw new Error('no send_message tool')

    expect(tool.pathFields).toEqual([
      {
        field: 'files',
        presence: EPathPresence.Optional,
        form: EPathForm.Absolute,
        content: EContentAccess.Reads,
      },
    ])
    expect(tool.inputSchema.safeParse({ to: 'p1', text: 'x', files: [''] }).success).toBe(false)
    expect(
      tool.inputSchema.safeParse({
        to: 'p1',
        text: 'x',
        files: Array.from({ length: MAX_MESSAGE_UPLOADS + 1 }, (_unused, index) => `f${index}`),
      }).success,
    ).toBe(false)
  })

  it('is eager, and its description says the message wakes the receiver', () => {
    const { ctx } = rig()
    const tool = sessionsPod.tools?.(ctx).find((candidate) => candidate.name === 'send_message')

    expect((tool as { deferred?: true } | undefined)?.deferred).toBeUndefined()
    expect(tool?.description).toContain('A message wakes the receiver')
    expect(tool?.description).toContain('"parent"')
    expect(tool?.description).toContain('this tool reaches agents and sessions only')
    expect(tool?.description).toContain('`files` names files of this sandbox to send with it')
    expect(tool?.description).toContain('the receiver keeps them after this sandbox is archived')
  })
})
