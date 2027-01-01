import { describe, expect, it } from 'bun:test'

import {
  EDaemonAnswer,
  EKilledBy,
  EToolEffect,
  toCallId,
  toThreadId,
  type ToolCall,
  type ToolOutcome,
} from '@dltech/atlas-core'
import { EShellRunStatus } from '@dltech/atlas-protocol'

import { shellsPod } from '..'
import { adoptedShellHook } from '../adopted-shell'
import { recordShellEnding } from '../ending'
import { reconcileShells } from '../reconcile'
import { stateFor } from '../state'
import { rig } from './support'

const SHELL_ID = 'shell-1a2b3c4d'
const EXEC_KEY = 'call-1.0'

const bashCall = (input: Record<string, unknown> = { command: 'bun test' }): ToolCall => ({
  callId: toCallId('c1'),
  name: 'bash',
  input,
  effect: EToolEffect.Destructive,
  threadId: toThreadId('t1'),
})

const backgrounded = (over: Record<string, unknown> = {}): ToolOutcome => ({
  ok: true,
  output: {
    command: 'bun test',
    description: 'Run the suite',
    shellId: SHELL_ID,
    backgrounded: true,
    timedOut: false,
    stdout: 'compiling\n',
    stderr: '',
    truncated: false,
    ...over,
  },
  modelText: 'still running',
})

const seedShellUnrecorded = async (harness: ReturnType<typeof rig>): Promise<string> => {
  const shellId = `shell-${crypto.randomUUID().slice(0, 8)}`
  await harness.ctx.call({ op: 'shells.launch', shellId, command: 'bun test', cwd: '/work' })
  return shellId
}

const settle = async (): Promise<void> => {
  for (let turns = 0; turns < 20; turns += 1) await Bun.sleep(1)
}

const run = async (args: {
  harness: ReturnType<typeof rig>
  result: ToolOutcome
  input?: Record<string, unknown>
  projectDirectory?: string
}) =>
  adoptedShellHook({ ctx: args.harness.ctx, state: stateFor(args.harness.ctx) }).run({
    call: bashCall(args.input),
    result: args.result,
    projectDirectory: args.projectDirectory ?? '/work',
    signal: new AbortController().signal,
  })

describe('a bash call whose sandbox stopped answering', () => {
  it('records the start, then the real ending the sandbox still holds', async () => {
    const harness = rig()
    const shellId = await seedShellUnrecorded(harness)
    const shell = harness.shells.get(shellId)
    if (shell === undefined) throw new Error('no shell')
    shell.info = { ...shell.info, status: EShellRunStatus.Exited, exitCode: 0 }

    await run({ harness, result: backgrounded({ shellId, lostContact: true, execKey: EXEC_KEY }) })
    await settle()

    expect(harness.ctx.events().map((event) => event.type)).toContain('background-shell-started')
    expect(harness.notices).toHaveLength(1)
    expect(harness.notices[0]?.event).toMatchObject({ shellId, exitCode: 0 })
  })

  it('says contact was lost when the sandbox has no record of the command', async () => {
    const harness = rig()

    await run({ harness, result: backgrounded({ lostContact: true, execKey: EXEC_KEY }) })
    await settle()

    expect(harness.notices[0]?.event).toMatchObject({
      shellId: SHELL_ID,
      killedBy: EKilledBy.LostContact,
    })
  })

  it('claims a command that still runs in the foreground instead of calling it lost', async () => {
    const harness = rig()
    harness.foreground.set(EXEC_KEY, 'bun test')

    await run({ harness, result: backgrounded({ lostContact: true, execKey: EXEC_KEY }) })
    await settle()

    expect(harness.shells.get(SHELL_ID)?.info.status).toBe(EShellRunStatus.Running)
    expect(harness.notices).toEqual([])

    harness.finish(SHELL_ID, EShellRunStatus.Exited, 7)
    await settle()
    expect(
      harness.ctx.events().filter((event) => event.type === 'background-shell-started'),
    ).toHaveLength(1)
  })

  it('leaves a command open that the sandbox runs but cannot hand over yet', async () => {
    const harness = rig()
    harness.answers.set(EXEC_KEY, EDaemonAnswer.Running)

    await run({ harness, result: backgrounded({ lostContact: true, execKey: EXEC_KEY }) })
    await settle()

    expect(harness.notices).toEqual([])
  })

  it('does not call the command lost when the sandbox does not say what became of it', async () => {
    const harness = rig()
    harness.answers.set(EXEC_KEY, undefined)

    await run({ harness, result: backgrounded({ lostContact: true, execKey: EXEC_KEY }) })
    await settle()

    expect(harness.notices).toEqual([])
  })

  it('lets a host that took the session over before the tool result claim the command', async () => {
    const harness = rig()
    harness.foreground.set(EXEC_KEY, 'bun test')
    await harness.ctx.append([
      {
        type: 'background-shell-started',
        shellId: SHELL_ID,
        command: 'bun test',
        cwd: '/work',
        execKey: EXEC_KEY,
      },
    ])

    await reconcileShells({ ctx: harness.ctx, state: stateFor(harness.ctx) })

    expect(harness.shells.has(SHELL_ID)).toBe(true)
    expect(harness.notices).toEqual([])
  })

  it('keeps the shell open while the sandbox is still away', async () => {
    const harness = rig()
    harness.failing.add('shells.list')

    await run({ harness, result: backgrounded({ lostContact: true, execKey: EXEC_KEY }) })
    await settle()

    expect(harness.notices).toEqual([])
  })
})

describe('a bash call the daemon moved to the background', () => {
  it('records an ending that was dropped with the link before the start was recorded', async () => {
    const harness = rig()
    const shellId = await seedShellUnrecorded(harness)
    const shell = harness.shells.get(shellId)
    if (shell === undefined) throw new Error('no shell')
    shell.info = { ...shell.info, status: EShellRunStatus.Exited, exitCode: 3 }
    shellsPod.onDaemonRelinked?.({ ctx: harness.ctx })
    await settle()

    await run({ harness, result: backgrounded({ shellId }) })
    await settle()

    expect(harness.notices).toHaveLength(1)
    expect(harness.notices[0]?.event).toMatchObject({ shellId, exitCode: 3 })
  })

  it('records the start of the shell the call became, with where it ran', async () => {
    const harness = rig()

    const outcome = await run({
      harness,
      result: backgrounded(),
      input: { command: 'bun test', workdir: '/elsewhere' },
    })

    expect(outcome.drafts).toEqual([
      {
        type: 'background-shell-started',
        shellId: SHELL_ID,
        command: 'bun test',
        description: 'Run the suite',
        cwd: '/elsewhere',
      },
    ])
  })

  it('marks a shell started with input as one shell_input can answer', async () => {
    const harness = rig()

    await run({ harness, result: backgrounded({ input: true }) })

    expect(stateFor(harness.ctx).inputs.has(SHELL_ID)).toBe(true)
  })

  it('leaves a shell without input unmarked', async () => {
    const harness = rig()

    await run({ harness, result: backgrounded() })

    expect(stateFor(harness.ctx).inputs.has(SHELL_ID)).toBe(false)
  })

  it('falls back to the project directory for a command with no workdir', async () => {
    const harness = rig()

    const outcome = await run({ harness, result: backgrounded() })

    expect(outcome.drafts).toEqual([
      {
        type: 'background-shell-started',
        shellId: SHELL_ID,
        command: 'bun test',
        description: 'Run the suite',
        cwd: '/work',
      },
    ])
  })

  it('records the named start, then the ending that arrived before the call returned', async () => {
    const harness = rig()
    const shellId = await seedShellUnrecorded(harness)
    harness.print(shellId, 'done\n')
    harness.finish(shellId, EShellRunStatus.Exited, 0)
    await recordShellEnding({
      ctx: harness.ctx,
      state: stateFor(harness.ctx),
      frame: harness.frame(shellId),
    })

    const outcome = await run({ harness, result: backgrounded({ shellId }) })

    expect(outcome).toEqual({})
    expect(harness.log).toMatchObject([
      { type: 'background-shell-started', shellId, description: 'Run the suite' },
    ])
    expect(harness.notices.at(-1)?.event).toMatchObject({
      type: 'background-shell-ended',
      shellId,
      description: 'Run the suite',
      output: 'done\n',
    })
    expect(stateFor(harness.ctx).unclaimed.has(shellId)).toBe(false)
  })

  it('leaves the row alone when the ending already recorded it', async () => {
    const harness = rig()
    await harness.ctx.append([
      { type: 'background-shell-started', shellId: SHELL_ID, command: 'bun test' },
    ])

    const outcome = await run({ harness, result: backgrounded() })

    expect(outcome).toEqual({})
    expect(harness.log.filter((event) => event.type === 'background-shell-started')).toHaveLength(1)
  })

  it('ignores a command that finished inside its window', async () => {
    const harness = rig()

    const outcome = await run({
      harness,
      result: backgrounded({ backgrounded: false, shellId: undefined }),
    })

    expect(outcome).toEqual({})
    expect(harness.log).toHaveLength(0)
  })

  it('ignores a failed call and every tool but bash', async () => {
    const harness = rig()

    expect(await run({ harness, result: { ok: false, reason: 'interrupted' } })).toEqual({})
    const other = await adoptedShellHook({
      ctx: harness.ctx,
      state: stateFor(harness.ctx),
    }).run({
      call: { ...bashCall(), name: 'grep' },
      result: backgrounded(),
      projectDirectory: '/work',
      signal: new AbortController().signal,
    })
    expect(other).toEqual({})
  })

  it('streams the adopted shell live, so its output reaches the operator', async () => {
    const harness = rig()

    await run({ harness, result: backgrounded() })
    await settle()

    expect(harness.calls.some((op) => op.op === 'shells.read' && op.shellId === SHELL_ID)).toBe(
      true,
    )
  })
})
