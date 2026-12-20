import { describe, expect, test } from 'bun:test'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ToolSet } from 'ai'

import { parseUnifiedDiff } from '../../tool-parts/diff'
import { fileTools } from '../file-tools'

const rootOf = async (): Promise<string> => await mkdtemp(join(tmpdir(), 'atlas-write-diff-'))

const writeOf = (tools: ToolSet) => {
  const write = tools['write']
  if (write?.execute === undefined) throw new Error('no write tool')
  return write
}

const run = async (args: {
  tools: ToolSet
  input: { path: string; content: string }
}): Promise<{
  path: string
  created: boolean
  bytes: number
  diff: string
  modelText?: string
}> => {
  const write = writeOf(args.tools)
  const output = await write.execute?.(args.input, {
    toolCallId: 'c1',
    messages: [],
    context: undefined,
  })
  return output as {
    path: string
    created: boolean
    bytes: number
    diff: string
    modelText?: string
  }
}

describe('write returns a diff', () => {
  test('a new file is drawn as every line added', async () => {
    const root = await rootOf()
    const tools = fileTools({ root })
    const output = await run({ tools, input: { path: 'new.txt', content: 'one\ntwo\n' } })

    expect(output.created).toBe(true)
    expect(output.diff).toContain('--- /dev/null')
    expect(output.diff).toContain('+++ ')
    expect(parseUnifiedDiff(output.diff)).toEqual([
      {
        oldStart: 1,
        oldLines: 0,
        newStart: 1,
        newLines: 2,
        lines: [
          { kind: 'added', text: 'one', newLine: 1 },
          { kind: 'added', text: 'two', newLine: 2 },
        ],
      },
    ])
    expect(await readFile(join(root, 'new.txt'), 'utf8')).toBe('one\ntwo\n')
  })

  test('an overwrite is drawn against the file it replaced', async () => {
    const root = await rootOf()
    await writeFile(join(root, 'secrets.env'), 'alpha=1\nbravo=2\ncharlie=3\n', 'utf8')
    const tools = fileTools({ root })
    const output = await run({
      tools,
      input: { path: 'secrets.env', content: 'alpha=1\nbravo=22\ncharlie=3\n' },
    })

    expect(output.created).toBe(false)
    const hunks = parseUnifiedDiff(output.diff)
    expect(hunks).toHaveLength(1)
    const lines = hunks[0]?.lines ?? []
    expect(lines.filter((line) => line.kind === 'removed').map((line) => line.text)).toEqual([
      'bravo=2',
    ])
    expect(lines.filter((line) => line.kind === 'added').map((line) => line.text)).toEqual([
      'bravo=22',
    ])
  })

  test('the model text stays the sentence it was', async () => {
    const root = await rootOf()
    const tools = fileTools({ root })
    const write = writeOf(tools)
    const created = await run({ tools, input: { path: 'created.txt', content: 'a\n' } })
    const updated = await run({ tools, input: { path: 'created.txt', content: 'b\n' } })

    expect(created.modelText).toBe(`File created successfully at: ${created.path}`)
    expect(updated.modelText).toBe(`The file ${updated.path} has been updated successfully.`)

    const text = updated.modelText ?? ''
    const modelOutput = await write.toModelOutput?.({
      toolCallId: 'c1',
      input: { path: 'created.txt', content: 'c\n' },
      output: updated,
    })
    expect(modelOutput).toEqual({ type: 'text', value: text })
  })
})
