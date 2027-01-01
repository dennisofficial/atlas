import { describe, expect, it } from 'bun:test'

import { COMMAND_OUTPUT_TAIL_CHARACTERS, type CommandOutputFrame } from '@dltech/atlas-protocol'

import {
  appendCommandOutput,
  NO_COMMAND_OUTPUT,
  watchCommandOutput,
  type CommandOutputSubscribe,
} from '../command-output-watch'

const CALL = { sessionId: 'ses-1', callId: 'cal-1' }

const folded = (frames: readonly CommandOutputFrame[]) =>
  frames.reduce((output, frame) => appendCommandOutput({ output, frame }), NO_COMMAND_OUTPUT)

describe('appendCommandOutput', () => {
  it('joins frames that follow each other', () => {
    expect(
      folded([
        { epoch: 1, source: 'a', offset: 0, text: 'one\n' },
        { epoch: 1, source: 'a', offset: 4, text: 'two\n' },
      ]).text,
    ).toBe('one\ntwo\n')
  })

  it('drops what a repeated tail already showed', () => {
    const first = folded([{ epoch: 1, source: 'a', offset: 0, text: 'one\n' }])
    expect(
      appendCommandOutput({
        output: first,
        frame: { epoch: 1, source: 'a', offset: 0, text: 'one\n' },
      }),
    ).toBe(first)
    expect(
      appendCommandOutput({
        output: first,
        frame: { epoch: 1, source: 'a', offset: 0, text: 'one\ntwo' },
      }).text,
    ).toBe('one\ntwo')
  })

  it('starts over on a gap and on another source', () => {
    expect(
      folded([
        { epoch: 1, source: 'a', offset: 0, text: 'old' },
        { epoch: 1, source: 'a', offset: 900, text: 'after the gap' },
      ]).text,
    ).toBe('after the gap')
    expect(
      folded([
        { epoch: 1, source: 'a', offset: 0, text: 'old host' },
        { epoch: 2, source: 'b', offset: 0, text: 'new' },
      ]).text,
    ).toBe('new')
  })

  it('ignores a late frame of the host that lost the command', () => {
    expect(
      folded([
        { epoch: 1, source: 'a', offset: 0, text: 'before\n' },
        { epoch: 2, source: 'b', offset: 0, text: 'before\nafter\n' },
        { epoch: 1, source: 'a', offset: 7, text: 'stale\n' },
      ]).text,
    ).toBe('before\nafter\n')
  })

  it('keeps only the newest tail', () => {
    const output = folded([
      { epoch: 1, source: 'a', offset: 0, text: 'x'.repeat(COMMAND_OUTPUT_TAIL_CHARACTERS) },
      { epoch: 1, source: 'a', offset: COMMAND_OUTPUT_TAIL_CHARACTERS, text: 'end' },
    ])
    expect(output.text).toHaveLength(COMMAND_OUTPUT_TAIL_CHARACTERS)
    expect(output.text.endsWith('end')).toBe(true)
  })
})

const subscriptionsOf = () => {
  const opened: Parameters<CommandOutputSubscribe>[1][] = []
  let closed = 0
  const subscribe: CommandOutputSubscribe = (_input, handlers) => {
    opened.push(handlers)
    return {
      unsubscribe: () => {
        closed += 1
      },
    }
  }
  return { subscribe, opened, closed: () => closed }
}

describe('watchCommandOutput', () => {
  it('reports the whole text after each frame and ignores a malformed one', () => {
    const { subscribe, opened } = subscriptionsOf()
    const texts: string[] = []
    const stop = watchCommandOutput({ call: CALL, subscribe, onText: (text) => texts.push(text) })
    opened[0]?.onData({ epoch: 1, source: 'a', offset: 0, text: 'one\n' })
    opened[0]?.onData({ nonsense: true })
    opened[0]?.onData({ epoch: 1, source: 'a', offset: 4, text: 'two\n' })
    stop()
    expect(texts).toEqual(['one\n', 'one\ntwo\n'])
  })

  it('subscribes again after an error and keeps the text', async () => {
    const { subscribe, opened } = subscriptionsOf()
    const texts: string[] = []
    const stop = watchCommandOutput({
      call: CALL,
      subscribe,
      onText: (text) => texts.push(text),
      resubscribeMs: 1,
    })
    opened[0]?.onData({ epoch: 1, source: 'a', offset: 0, text: 'one\n' })
    opened[0]?.onError()
    opened[0]?.onComplete()
    await Bun.sleep(20)
    expect(opened).toHaveLength(2)
    opened[1]?.onData({ epoch: 1, source: 'a', offset: 0, text: 'one\ntwo\n' })
    stop()
    expect(texts.at(-1)).toBe('one\ntwo\n')
  })

  it('unsubscribes and never reopens once stopped', async () => {
    const { subscribe, opened, closed } = subscriptionsOf()
    const texts: string[] = []
    const stop = watchCommandOutput({
      call: CALL,
      subscribe,
      onText: (text) => texts.push(text),
      resubscribeMs: 1,
    })
    stop()
    opened[0]?.onError()
    opened[0]?.onData({ epoch: 1, source: 'a', offset: 0, text: 'late' })
    await Bun.sleep(10)
    expect(closed()).toBe(1)
    expect(opened).toHaveLength(1)
    expect(texts).toEqual([])
  })
})
