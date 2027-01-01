import { describe, expect, it } from 'bun:test'

import { ToolDispatcher, type DispatchArgs } from '@dltech/atlas-agent'
import { toCallId, toRunId, toThreadId, type EventDraft } from '@dltech/atlas-core'

import { withCommandOutput } from '../command-output-dispatcher'
import type { CommandOutputPort } from '../command-output-relay'

class PrintingDispatcher extends ToolDispatcher {
  constructor(private readonly fails = false) {
    super()
  }

  async dispatch(args: DispatchArgs): Promise<readonly EventDraft[]> {
    args.onOutput?.({ stream: 'stdout', text: 'printed' })
    if (this.fails) throw new Error('link lost')
    return []
  }
}

const outputOf = () => {
  const seen: string[] = []
  const output: CommandOutputPort = {
    open: ({ sessionId, callId, epoch }) => {
      seen.push(`open ${sessionId} ${callId} ${epoch}`)
      return { push: (text) => seen.push(text), close: () => seen.push('close') }
    },
  }
  return { output, seen }
}

const callOf = (args: { name: string; pushed: string[] }): DispatchArgs => ({
  call: {
    callId: toCallId('cal-1'),
    name: args.name,
    input: {},
    runId: toRunId('run-1'),
    threadId: toThreadId('thread-1'),
  },
  signal: new AbortController().signal,
  projectDirectory: '/work',
  events: [],
  onOutput: (chunk) => args.pushed.push(chunk.text),
})

describe('withCommandOutput', () => {
  it('keeps the output of a command off the session stream', async () => {
    const { output, seen } = outputOf()
    const pushed: string[] = []
    await withCommandOutput({
      inner: new PrintingDispatcher(),
      sessionId: 'ses-1',
      epoch: 7,
      output,
    }).dispatch(callOf({ name: 'bash', pushed }))
    expect(seen).toEqual(['open ses-1 cal-1 7', 'printed', 'close'])
    expect(pushed).toEqual([])
  })

  it('leaves the output of every other tool on the session stream', async () => {
    const { output, seen } = outputOf()
    const pushed: string[] = []
    await withCommandOutput({
      inner: new PrintingDispatcher(),
      sessionId: 'ses-1',
      epoch: 7,
      output,
    }).dispatch(callOf({ name: 'browser', pushed }))
    expect(seen).toEqual([])
    expect(pushed).toEqual(['printed'])
  })

  it('closes the tail of a command that throws', async () => {
    const { output, seen } = outputOf()
    const dispatcher = withCommandOutput({
      inner: new PrintingDispatcher(true),
      sessionId: 'ses-1',
      epoch: 7,
      output,
    })
    await expect(dispatcher.dispatch(callOf({ name: 'bash', pushed: [] }))).rejects.toThrow(
      'link lost',
    )
    expect(seen.at(-1)).toBe('close')
  })
})
