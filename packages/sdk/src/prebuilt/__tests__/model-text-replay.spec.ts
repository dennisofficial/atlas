import { describe, expect, test } from 'bun:test'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { convertToModelMessages, type ModelMessage, type ToolSet, type UIMessage } from 'ai'

import { bashTool } from '../bash'
import { fileTools } from '../file-tools'

type Case = { name: string; input: Record<string, unknown> }

const rootOf = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), 'atlas-model-text-'))
  await mkdir(join(root, 'nested'))
  await writeFile(join(root, 'notes.txt'), 'alpha\nbravo\ncharlie\n', 'utf8')
  await writeFile(join(root, 'nested', 'deep.ts'), 'const needle = 1\n', 'utf8')
  await writeFile(join(root, 'edit.txt'), 'one\ntwo\n', 'utf8')
  return root
}

const modelTextOf = async (args: {
  tools: ToolSet
  name: string
  input: Record<string, unknown>
  withTools?: boolean | undefined
}): Promise<{ text: string; replayed: string }> => {
  const tool = args.tools[args.name]
  if (tool?.execute === undefined || tool.toModelOutput === undefined)
    throw new Error(`no tool ${args.name}`)
  const output = await tool.execute(args.input, {
    toolCallId: 'c1',
    messages: [],
    context: undefined,
  })
  const original = await tool.toModelOutput({ toolCallId: 'c1', input: args.input, output })
  if (original.type !== 'text') throw new Error('not text')
  const ui = JSON.parse(
    JSON.stringify([
      {
        id: 'm1',
        role: 'assistant',
        parts: [
          {
            type: `tool-${args.name}`,
            toolCallId: 'c1',
            state: 'output-available',
            input: args.input,
            output,
          },
        ],
      },
    ]),
  ) as UIMessage[]
  const messages: ModelMessage[] =
    args.withTools === false
      ? await convertToModelMessages(ui)
      : await convertToModelMessages(ui, { tools: args.tools })
  const content = messages.find((message) => message.role === 'tool')?.content
  const part = Array.isArray(content) ? content[0] : undefined
  const replayed = part !== undefined && 'output' in part ? part.output : undefined
  if (replayed === undefined || typeof replayed !== 'object' || replayed === null)
    throw new Error('no replayed output')
  const value = replayed as { type?: unknown; value?: unknown }
  const text = value.type === 'text' ? value.value : JSON.stringify(value.value)
  if (typeof text !== 'string') throw new Error('not a string output')
  return { text: original.value, replayed: text }
}

describe('a built-in tool keeps the exact model text across a serialized UI history', () => {
  test('every prebuilt tool replays the text it wrote', async () => {
    const root = await rootOf()
    const files = fileTools({ root })
    const bash = bashTool({ cwd: root })
    const cases: Case[] = [
      { name: 'bash', input: { command: 'printf model-text' } },
      { name: 'read', input: { path: 'notes.txt' } },
      { name: 'grep', input: { pattern: 'needle' } },
      { name: 'glob', input: { pattern: '**/*.ts' } },
      { name: 'write', input: { path: 'written.txt', content: 'hello' } },
      { name: 'edit', input: { path: 'edit.txt', oldString: 'one', newString: 'ONE' } },
      {
        name: 'multi_edit',
        input: {
          path: 'edit.txt',
          edits: [{ oldString: 'two', newString: 'TWO' }],
        },
      },
    ]
    for (const item of cases) {
      const tools: ToolSet = { ...files, ...bash }
      const { text, replayed } = await modelTextOf({ tools, name: item.name, input: item.input })
      expect([item.name, replayed]).toEqual([item.name, text])
    }
  })

  test('a JSON round trip keeps the bytes only when the tools are passed', async () => {
    const root = await rootOf()
    const tools: ToolSet = { ...fileTools({ root }), ...bashTool({ cwd: root }) }
    const input = { command: 'printf model-text' }
    const kept = await modelTextOf({ tools, name: 'bash', input })
    const lost = await modelTextOf({ tools, name: 'bash', input, withTools: false })

    expect(kept.replayed).toBe(kept.text)
    expect(lost.replayed).not.toBe(lost.text)
  })

  test('a read replays the numbered file contents, not its metadata', async () => {
    const root = await rootOf()
    const { text, replayed } = await modelTextOf({
      tools: fileTools({ root }),
      name: 'read',
      input: { path: 'notes.txt' },
    })
    expect(replayed).toBe(text)
    expect(replayed).toContain('1\talpha')
    expect(replayed).toContain('3\tcharlie')
    expect(replayed).not.toBe('{"path":"notes.txt","lines":3,"truncated":false}')
  })
})
