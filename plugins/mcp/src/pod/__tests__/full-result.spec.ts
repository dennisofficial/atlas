import { describe, expect, it } from 'bun:test'

import { toThreadId, type ToolOutcome } from '@dltech/atlas-core'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'
import { ECallStatus, type CallOp } from '@dltech/atlas-protocol'

import { McpBridgeTool } from '../bridge-tool'
import { resultSaverOf, type ResultSaver } from '../full-result'
import { MAX_FILE_LINE_CHARACTERS, readableTextOf, wrappedLinesOf } from '../readable'
import { MAX_MODEL_TEXT_CHARACTERS } from '../render'
import type { McpCallResult } from '../types'

const invocation = {
  input: {},
  signal: new AbortController().signal,
  idempotencyKey: 'call:1',
  projectDirectory: '/repo',
  threadId: toThreadId('t1'),
}

const transcript = Array.from({ length: 2_000 }, (_, index) => `Speaker 1: line ${index}`).join(
  '\n',
)

const toolAnswering = (args: { result: McpCallResult; save?: ResultSaver }) =>
  new McpBridgeTool({
    server: 'wispr',
    info: { name: 'get_meeting' },
    caller: () => ({
      name: 'wispr',
      call: async () => ({ kind: 'result', result: args.result }),
      save: args.save,
    }),
  })

const modelTextOf = (outcome: ToolOutcome): string => {
  if (!outcome.ok) throw new Error(outcome.reason)
  return outcome.modelText ?? ''
}

describe('an MCP result over the model limit', () => {
  it('keeps a short result whole and saves nothing', async () => {
    const saves: string[] = []
    const tool = toolAnswering({
      result: { content: [{ type: 'text', text: 'short' }] },
      save: async ({ name }) => {
        saves.push(name)
        return { ok: true, path: '/x' }
      },
    })

    expect(modelTextOf(await tool.invoke(invocation))).toBe('short')
    expect(saves).toEqual([])
  })

  it('shows the front and names the file that holds the whole result', async () => {
    const saved: { name: string; text: string }[] = []
    const tool = toolAnswering({
      result: { structuredContent: { title: 'Mom', transcript } },
      save: async ({ name, text }) => {
        saved.push({ name, text })
        return { ok: true, path: '/home/mcp-results/meeting.txt' }
      },
    })

    const text = modelTextOf(await tool.invoke(invocation))

    expect(text.startsWith(JSON.stringify({ title: 'Mom', transcript }).slice(0, 100))).toBe(true)
    expect(text).toContain(`Only the first ${MAX_MODEL_TEXT_CHARACTERS} of`)
    expect(text).toContain('The full result is saved at /home/mcp-results/meeting.txt')
    expect(saved[0]?.name).toBe('wispr-get_meeting-call:1')
    expect(saved[0]?.text).toContain(`=== transcript ===\n${transcript}`)
  })

  it('says why when the whole result could not be saved', async () => {
    const tool = toolAnswering({
      result: { content: [{ type: 'text', text: transcript.repeat(2) }] },
      save: async () => ({ ok: false, reason: 'no room' }),
    })

    const text = modelTextOf(await tool.invoke(invocation))

    expect(text).toContain('The full result could not be saved: no room')
  })
})

describe('the readable text of a saved result', () => {
  it('writes long text fields out line by line below the structure', () => {
    const text = readableTextOf({ meetings: [{ id: 'm1', notes: 'a\nb' }] })

    expect(text).toBe(
      [
        JSON.stringify(
          { meetings: [{ id: 'm1', notes: '[written out below under meetings[0].notes]' }] },
          null,
          2,
        ),
        '=== meetings[0].notes ===\na\nb',
      ].join('\n\n'),
    )
  })

  it('unfolds a text block that holds JSON', () => {
    expect(readableTextOf(JSON.stringify({ notes: 'a\nb' }))).toContain('=== notes ===\na\nb')
  })

  it('keeps plain text as it is', () => {
    expect(readableTextOf('plain\ntext')).toBe('plain\ntext')
  })
})

describe('the line wrap of a saved result', () => {
  const words = Array.from({ length: 600 }, (_, index) => `word${index}`).join(' ')

  it('breaks a long line at spaces, so every line fits one read line and no word splits', () => {
    const lines = wrappedLinesOf(words).split('\n')

    expect(lines.length).toBeGreaterThan(1)
    expect(lines.every((line) => line.length <= MAX_FILE_LINE_CHARACTERS)).toBe(true)
    expect(lines.join(' ')).toBe(words)
  })

  it('cuts a long line with no space at the limit', () => {
    const lines = wrappedLinesOf('x'.repeat(2_500)).split('\n')

    expect(lines.map((line) => line.length)).toEqual([1_000, 1_000, 500])
  })

  it('leaves short lines and their breaks alone', () => {
    expect(wrappedLinesOf('a\n\nb')).toBe('a\n\nb')
  })

  it('wraps the file a long result is saved to', async () => {
    let savedText = ''
    const tool = toolAnswering({
      result: { content: [{ type: 'text', text: words.repeat(10) }] },
      save: async ({ text }) => {
        savedText = text
        return { ok: true, path: '/x' }
      },
    })

    const text = modelTextOf(await tool.invoke(invocation))

    expect(savedText.split('\n').every((line) => line.length <= MAX_FILE_LINE_CHARACTERS)).toBe(
      true,
    )
    expect(text).toContain(`lines over ${MAX_FILE_LINE_CHARACTERS} characters wrapped at a space`)
  })
})

describe('the result saver', () => {
  it('writes the text under the session directory', async () => {
    const ops: CallOp[] = []
    const ctx: Pick<PluginPodContext, 'env' | 'call'> = {
      env: async () => ({ ATLAS_SESSION_DIR: '/atlas/home' }),
      call: async (op) => {
        ops.push(op)
        if (op.op === 'mkdir') return { status: ECallStatus.Ok, op: 'mkdir', value: null }
        return { status: ECallStatus.Ok, op: 'writeFile', value: null }
      },
    }

    const saved = await resultSaverOf(ctx)({ name: 'wispr-get_meeting-call:1', text: 'whole' })

    expect(saved).toEqual({
      ok: true,
      path: '/atlas/home/mcp-results/wispr-get_meeting-call-1.txt',
    })
    expect(ops).toEqual([
      { op: 'mkdir', path: '/atlas/home/mcp-results' },
      {
        op: 'writeFile',
        path: '/atlas/home/mcp-results/wispr-get_meeting-call-1.txt',
        content: 'whole',
      },
    ])
  })

  it('refuses when the session has no directory', async () => {
    const saved = await resultSaverOf({
      env: async () => ({}),
      call: async () => {
        throw new Error('unreachable')
      },
    })({ name: 'n', text: 't' })

    expect(saved.ok).toBe(false)
  })
})
