import { describe, expect, test } from 'bun:test'

import { fileTools } from '../prebuilt/file-tools'
import { bashTool } from '../prebuilt/bash'
import { isToolEvent, isToolPart } from '../tool-parts'

const cwd = process.cwd()

describe('prebuilt output contract', () => {
  test('bash returns the structured output its part type describes', async () => {
    const tool = bashTool({ cwd })['bash']
    if (tool?.execute === undefined) throw new Error('missing bash execute')
    const output = await tool.execute(
      { command: 'true' },
      { toolCallId: 'c1', messages: [], context: undefined },
    )
    expect(
      isToolPart(
        {
          type: 'dynamic-tool',
          toolName: 'bash',
          toolCallId: 'c1',
          state: 'output-available',
          input: { command: 'true' },
          output,
        },
        'bash',
      ),
    ).toBe(true)
  })

  test('read returns the structured output its event guard describes', async () => {
    const tool = fileTools({ root: cwd })['read']
    if (tool?.execute === undefined) throw new Error('missing read execute')
    const output = await tool.execute(
      { path: 'README.md', limit: 1 },
      { toolCallId: 'c1', messages: [], context: undefined },
    )
    const row = {
      id: 'e1',
      seq: 1,
      threadId: 't1',
      runId: 'r1',
      depth: 0,
      at: '2026-12-20T00:00:00Z',
      epoch: 0,
      prevHash: 'h',
      type: 'tool-result',
      callId: 'c1',
      name: 'read',
      output,
    }
    expect(isToolEvent(row, 'read')).toBe(true)
  })

  test('the model still reads the text the tool wrote', async () => {
    const tool = bashTool({ cwd })['bash']
    if (tool?.execute === undefined || tool.toModelOutput === undefined)
      throw new Error('missing bash output')
    const output = await tool.execute(
      { command: 'echo hello' },
      { toolCallId: 'c1', messages: [], context: undefined },
    )
    const converted = await tool.toModelOutput({
      toolCallId: 'c1',
      input: { command: 'echo hello' },
      output,
    })
    expect(converted.type).toBe('text')
    const text = converted.type === 'text' ? converted.value : ''
    expect(text).toContain('hello')
    expect(typeof output).toBe('object')
  })
})
