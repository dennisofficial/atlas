import { testRender } from '@opentui/react/test-utils'
import { afterEach, describe, expect, test } from 'bun:test'
import React, { useState } from 'react'

import { toCallId } from '@dltech/atlas-core'
import type { CommandOutputSubscribe } from '@dltech/atlas-client/session'
import type { CommandOutputInput } from '@dltech/atlas-protocol'

import { ECallState, type ToolCall } from '../../../../store'
import { frameShowing, frameWhen } from '../../../__tests__/waiting'
import { grammarsReady, teardown } from '../../../markdown/__tests__/harness'
import { CommandOutputProvider } from '../command-output'
import { ToolRunBlock } from '../tool-run-block'
import { ToolTerminal } from '../tool-terminal'

await grammarsReady()

const SESSION_ID = 'session-one'

const QUIET_MS = 300

const fakeOutput = () => {
  const watched: CommandOutputInput[] = []
  const released: string[] = []
  const listeners = new Map<string, (value: unknown) => void>()
  let sources = 0
  const subscribe: CommandOutputSubscribe = (input, handlers) => {
    watched.push(input)
    listeners.set(input.callId, handlers.onData)
    return {
      unsubscribe: () => {
        released.push(input.callId)
        listeners.delete(input.callId)
      },
    }
  }
  const push = (args: { callId: string; text: string }): void => {
    sources += 1
    listeners.get(args.callId)?.({ epoch: 1, source: `run-${sources}`, offset: 0, text: args.text })
  }
  return { watched, released, subscribe, push }
}

const call = (args: {
  id: string
  name?: string
  command: string
  state?: ECallState
  output?: unknown
  liveOutput?: string
  waiting?: boolean
}): ToolCall => ({
  callId: toCallId(args.id),
  name: args.name ?? 'bash',
  input: { command: args.command },
  output: args.output,
  modelText: '',
  state: args.state ?? ECallState.Pending,
  note: null,
  at: null,
  settledAt: null,
  attachments: [],
  ...(args.liveOutput === undefined ? {} : { liveOutput: args.liveOutput }),
  ...(args.waiting === undefined ? {} : { waiting: args.waiting }),
})

const RUNNING = call({ id: 'one', command: 'bun run build' })

const SETTLED = call({
  id: 'one',
  command: 'bun run build',
  state: ECallState.Ok,
  output: { stdout: 'the durable output', exitCode: 0 },
})

type Setup = Awaited<ReturnType<typeof testRender>>

const mounted: Setup[] = []

afterEach(async () => {
  for (const setup of mounted.splice(0)) await teardown(setup)
})

const mount = async (node: React.ReactNode): Promise<Setup> => {
  const setup = await testRender(node, { width: 100, height: 40 })
  mounted.push(setup)
  globalThis.IS_REACT_ACT_ENVIRONMENT = false
  await setup.flush()
  return setup
}

const terminalsOf = async (initial: readonly ToolCall[]) => {
  const output = fakeOutput()
  let replace: (calls: readonly ToolCall[]) => void = () => undefined

  function Terminals(): React.ReactNode {
    const [calls, setCalls] = useState(initial)
    replace = setCalls
    return (
      <CommandOutputProvider sessionId={SESSION_ID} subscribe={output.subscribe}>
        <box flexDirection="column">
          {calls.map((entry) => (
            <ToolTerminal key={entry.callId} call={entry} inner={80} />
          ))}
        </box>
      </CommandOutputProvider>
    )
  }

  const setup = await mount(<Terminals />)
  return { output, setup, replace: (calls: readonly ToolCall[]) => replace(calls) }
}

const until = async (holds: () => boolean): Promise<void> => {
  const deadline = Date.now() + 5_000
  while (!holds()) {
    if (Date.now() > deadline) throw new Error('the condition never held')
    await Bun.sleep(5)
  }
}

describe('a running command in a mounted terminal panel', () => {
  test('subscribes with the session and call, and shows the tail as a terminal would', async () => {
    const { output, setup } = await terminalsOf([RUNNING])
    await until(() => output.watched.length === 1)
    expect(output.watched).toEqual([{ sessionId: SESSION_ID, callId: 'one' }])

    const rows = Array.from({ length: 20 }, (_unused, index) => `step-${index + 1};`)
    output.push({ callId: 'one', text: `${rows.join('\n')}\n10%\r\x1B[32m100%\x1B[0m\n` })

    const frame = await frameShowing({ setup, text: '100%' })
    expect(frame).not.toContain('10%\r')
    expect(frame).not.toContain(' 10% ')
    expect(frame).toContain('step-10;')
    expect(frame).not.toContain('step-9;')
    expect(frame).toContain('step-20;')
  })

  test('draws no new frame while the shown tail stays the same', async () => {
    const { output, setup } = await terminalsOf([RUNNING])
    await until(() => output.watched.length === 1)
    output.push({ callId: 'one', text: 'compiling\n' })
    await frameShowing({ setup, text: 'compiling' })
    await Bun.sleep(QUIET_MS)

    const before = setup.renderer.getStats().frameCount
    output.push({ callId: 'one', text: 'compiling\n' })
    output.push({ callId: 'one', text: 'stale\rcompiling\n\n' })
    await Bun.sleep(QUIET_MS)

    expect(setup.renderer.getStats().frameCount - before).toBe(0)
  })

  test('unsubscribes once the call settles and shows the durable output', async () => {
    const { output, setup, replace } = await terminalsOf([RUNNING])
    await until(() => output.watched.length === 1)
    output.push({ callId: 'one', text: 'half way there\n' })
    await frameShowing({ setup, text: 'half way there' })

    replace([SETTLED])

    const frame = await frameShowing({ setup, text: 'the durable output' })
    await until(() => output.released.length === 1)
    expect(frame).not.toContain('half way there')
    expect(output.watched).toHaveLength(1)
  })

  test('unsubscribes when the panel unmounts', async () => {
    const { output, replace } = await terminalsOf([RUNNING])
    await until(() => output.watched.length === 1)

    replace([])

    await until(() => output.released.length === 1)
    expect(output.released).toEqual(['one'])
  })

  test('keeps two commands apart', async () => {
    const { output, setup } = await terminalsOf([
      RUNNING,
      call({ id: 'two', command: 'bun run lint' }),
    ])
    await until(() => output.watched.length === 2)
    output.push({ callId: 'two', text: 'from the linter\n' })
    output.push({ callId: 'one', text: 'from the build\n' })

    const frame = await frameWhen({
      setup,
      holds: (text) => text.includes('from the linter') && text.includes('from the build'),
    })

    expect(frame.indexOf('from the build')).toBeLessThan(frame.indexOf('$ bun run lint'))
    expect(frame.indexOf('from the linter')).toBeGreaterThan(frame.indexOf('$ bun run lint'))
  })

  test('does not subscribe for a settled, held or unapproved command', async () => {
    const { output, setup } = await terminalsOf([
      SETTLED,
      call({ id: 'held', command: 'bun test', waiting: true }),
      call({ id: 'asking', command: 'git push', state: ECallState.AwaitingApproval }),
    ])
    await frameShowing({ setup, text: 'the durable output' })
    await Bun.sleep(QUIET_MS)

    expect(output.watched).toEqual([])
  })

  test('leaves the live output of another tool on the session stream', async () => {
    const { output, setup } = await terminalsOf([
      call({ id: 'three', name: 'browser', command: 'open', liveOutput: 'pushed by the stream' }),
    ])

    await frameShowing({ setup, text: 'pushed by the stream' })
    expect(output.watched).toEqual([])
  })
})

const runBlockOf = async (calls: readonly ToolCall[]) => {
  const output = fakeOutput()
  const setup = await mount(
    <CommandOutputProvider sessionId={SESSION_ID} subscribe={output.subscribe}>
      <ToolRunBlock
        run={{ key: 'tools:one', openedBy: toCallId('one'), calls }}
        width={100}
        cwd="/repo"
      />
    </CommandOutputProvider>,
  )
  return { output, setup }
}

describe('a running command in a tool run', () => {
  test('subscribes while its panel stands open under the row', async () => {
    const { output, setup } = await runBlockOf([RUNNING])

    await frameShowing({ setup, text: '$ bun run build' })
    await until(() => output.watched.length === 1)
  })

  test('subscribes only for the one shown when repeats fold into a single row', async () => {
    const { output, setup } = await runBlockOf([
      RUNNING,
      call({ id: 'two', command: 'bun run build' }),
    ])

    await frameShowing({ setup, text: '× 2' })
    await Bun.sleep(QUIET_MS)

    expect(output.watched).toEqual([{ sessionId: SESSION_ID, callId: 'two' }])
  })
})
