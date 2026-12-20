import { describe, expect, test } from 'bun:test'
import { EWebSearchBackend, type RecordEvent } from '@dltech/atlas-core'

import { EPageFormat } from '@dltech/atlas-plugin-web/pod'

import {
  isToolEvent,
  isToolPart,
  toolGroupSummaryOf,
  toolTitleOf,
  type ToolInputOf,
  type ToolName,
  type ToolOutputOf,
} from '../index'

const rowOf = (body: object): RecordEvent =>
  ({
    id: 'e1',
    seq: 1,
    threadId: 't1',
    runId: 'r1',
    depth: 0,
    at: '2026-12-20T00:00:00Z',
    epoch: 0,
    prevHash: 'h',
    ...body,
  }) as RecordEvent

type Sample<K extends ToolName> = {
  input: ToolInputOf<K>
  output: ToolOutputOf<K>
  title: string
}

const samples = {
  bash: {
    input: { command: 'bun test\n  --coverage' },
    output: {
      command: 'bun test',
      description: 'run tests',
      exitCode: 0,
      stdout: 'ok\n',
      stderr: '',
      truncated: false,
      timedOut: false,
    },
    title: 'bun test --coverage',
  },
  read: {
    input: { path: '/workspace/apps/web/src/page.tsx' },
    output: { path: '/workspace/apps/web/src/page.tsx', lines: 3, truncated: false },
    title: '/workspace/apps/web/src/page.tsx',
  },
  write: {
    input: { path: '/workspace/README.md', content: 'hello' },
    output: { path: '/workspace/README.md', created: true, bytes: 5 },
    title: '/workspace/README.md',
  },
  edit: {
    input: { path: '/workspace/a.ts', oldString: 'one', newString: 'two' },
    output: { path: '/workspace/a.ts', diff: '--- /workspace/a.ts\n+++ /workspace/a.ts\n' },
    title: '/workspace/a.ts',
  },
  multi_edit: {
    input: { path: '/workspace/b.ts', edits: [{ oldString: 'x', newString: 'y' }] },
    output: { path: '/workspace/b.ts', diff: '--- /workspace/b.ts\n+++ /workspace/b.ts\n' },
    title: '/workspace/b.ts',
  },
  grep: {
    input: { pattern: 'publish_pull_request' },
    output: {
      pattern: 'publish_pull_request',
      matches: ['a.ts:1:x'],
      paths: ['a.ts'],
      truncated: false,
    },
    title: 'publish_pull_request',
  },
  glob: {
    input: { pattern: '**/*.tsx' },
    output: { pattern: '**/*.tsx', paths: ['a.tsx'], truncated: false },
    title: '**/*.tsx',
  },
  web_search: {
    input: { query: 'agent sdk event sink', count: 8 },
    output: {
      query: 'agent sdk event sink',
      backend: EWebSearchBackend.Jina,
      results: [{ title: 'SDK', url: 'https://example.org/sdk' }],
    },
    title: 'agent sdk event sink',
  },
  web_fetch: {
    input: { url: 'https://example.org/a', format: EPageFormat.Markdown },
    output: {
      url: 'https://example.org/a',
      finalUrl: 'https://example.org/a',
      bytes: 12,
      body: 'hello',
      truncated: false,
      format: EPageFormat.Markdown,
      cached: false,
    },
    title: 'https://example.org/a',
  },
  agent_spawn: {
    input: { brief: 'Fix the failing tests\nin packages/sdk' },
    output: { agentId: 'sub-agent-1', threadId: 'sub-agent-1' },
    title: 'Fix the failing tests in packages/sdk',
  },
  final_answer: {
    input: { answer: 42 },
    output: { answer: 42 },
    title: 'final answer',
  },
} satisfies { [K in ToolName]: Sample<K> }

const partOf = <K extends ToolName>(args: {
  name: K
  input: ToolInputOf<K>
  output: ToolOutputOf<K>
  dynamic?: boolean
}) =>
  args.dynamic === true
    ? {
        type: 'dynamic-tool',
        toolName: args.name as string,
        toolCallId: 'c1',
        state: 'output-available',
        input: args.input,
        output: args.output,
      }
    : {
        type: `tool-${args.name}`,
        toolCallId: 'c1',
        state: 'output-available',
        input: args.input,
        output: args.output,
      }

const names = Object.keys(samples) as ToolName[]

describe('isToolPart', () => {
  for (const name of names) {
    test(`narrows a live ${name} part on its tool call and its shape`, () => {
      const sample = samples[name]
      expect(isToolPart(partOf({ name, input: sample.input, output: sample.output }), name)).toBe(
        true,
      )
      expect(
        isToolPart(
          partOf({ name, input: sample.input, output: sample.output, dynamic: true }),
          name,
        ),
      ).toBe(true)
    })
  }

  test('narrows the output-error state with its input', () => {
    const part = {
      type: 'tool-bash',
      toolCallId: 'c1',
      state: 'output-error',
      input: { command: 'ls' },
      errorText: 'exit 1',
    }
    expect(isToolPart(part, 'bash')).toBe(true)
    expect(isToolPart({ ...part, input: { path: 'a' } }, 'bash')).toBe(false)
  })

  test('refuses a right name with a wrong shape', () => {
    expect(
      isToolPart(
        { type: 'tool-bash', toolCallId: 'c1', state: 'input-available', input: 'x' },
        'bash',
      ),
    ).toBe(false)
    expect(
      isToolPart(
        {
          type: 'tool-read',
          toolCallId: 'c1',
          state: 'output-available',
          input: { path: 'a' },
          output: { nope: true },
        },
        'read',
      ),
    ).toBe(false)
  })

  test('refuses another tool, a missing call id and an unknown state', () => {
    expect(isToolPart(partOf({ name: 'bash', ...samples.bash }), 'read')).toBe(false)
    expect(
      isToolPart({ type: 'tool-bash', state: 'input-available', input: { command: 'ls' } }, 'bash'),
    ).toBe(false)
    expect(
      isToolPart(
        { type: 'tool-bash', toolCallId: 'c1', state: 'mostly-there', input: { command: 'ls' } },
        'bash',
      ),
    ).toBe(false)
  })

  test('accepts partial input only while it streams', () => {
    expect(
      isToolPart({ type: 'tool-bash', toolCallId: 'c1', state: 'input-streaming' }, 'bash'),
    ).toBe(true)
    expect(
      isToolPart(
        {
          type: 'tool-bash',
          toolCallId: 'c1',
          state: 'input-available',
          input: { command: '' },
        },
        'bash',
      ),
    ).toBe(false)
  })
})

describe('isToolEvent', () => {
  for (const name of names) {
    test(`narrows a stored ${name} call and result`, () => {
      const sample = samples[name]
      const called = rowOf({ type: 'tool-called', callId: 'c1', name, input: sample.input })
      const result = rowOf({ type: 'tool-result', callId: 'c1', name, output: sample.output })
      expect(isToolEvent(called, name)).toBe(true)
      expect(isToolEvent(result, name)).toBe(true)
      expect(isToolEvent({ type: 'event', event: called }, name)).toBe(true)
    })
  }

  test('refuses a wrong name, a missing call id and a wrong shape', () => {
    const called = rowOf({
      type: 'tool-called',
      callId: 'c1',
      name: 'bash',
      input: { command: 'ls' },
    })
    expect(isToolEvent(called, 'read')).toBe(false)
    expect(
      isToolEvent(rowOf({ type: 'tool-called', name: 'bash', input: { command: 'ls' } }), 'bash'),
    ).toBe(false)
    expect(
      isToolEvent(
        rowOf({ type: 'tool-called', callId: 'c1', name: 'bash', input: { path: 'a' } }),
        'bash',
      ),
    ).toBe(false)
    expect(
      isToolEvent(
        rowOf({ type: 'tool-result', callId: 'c1', name: 'read', output: { nope: 1 } }),
        'read',
      ),
    ).toBe(false)
  })

  test('accepts a failed result with no output', () => {
    const failed = rowOf({
      type: 'tool-result',
      callId: 'c1',
      name: 'bash',
      error: { message: 'exit 1' },
    })
    expect(isToolEvent(failed, 'bash')).toBe(true)
  })
})

describe('toolTitleOf', () => {
  for (const name of names) {
    test(`titles a live ${name} part`, () => {
      const sample = samples[name]
      expect(toolTitleOf(partOf({ name, input: sample.input, output: sample.output }))).toBe(
        sample.title,
      )
    })

    test(`titles a stored ${name} call`, () => {
      const sample = samples[name]
      const called = rowOf({ type: 'tool-called', callId: 'c1', name, input: sample.input })
      expect(toolTitleOf(called)).toBe(sample.title)
    })
  }

  test('titles an MCP call by its server and tool, and any other name as itself', () => {
    expect(toolTitleOf({ type: 'tool-mcp__github__search_code', input: {} })).toBe(
      'github search_code',
    )
    expect(
      toolTitleOf(rowOf({ type: 'tool-called', name: 'deploy', callId: 'c1', input: {} })),
    ).toBe('deploy')
  })

  test('gives the generic title when the input is withheld', () => {
    const part = {
      type: 'tool-bash',
      toolCallId: 'c1',
      state: 'input-available',
      policy: { input: 'withheld' },
    }
    expect(toolTitleOf(part)).toBe('bash')
    const row = rowOf({
      type: 'tool-called',
      callId: 'c1',
      name: 'read',
      policy: { input: 'withheld' },
    })
    expect(toolTitleOf({ type: 'event', event: row })).toBe('read')
  })

  test('titles a summarised input from the summary', () => {
    const part = {
      type: 'tool-bash',
      toolCallId: 'c1',
      state: 'input-available',
      input: { command: 'git status --short' },
      policy: { input: 'summary' },
    }
    expect(toolTitleOf(part)).toBe('git status --short')
  })

  test('falls back to the name when the input has no title field', () => {
    expect(
      toolTitleOf({ type: 'tool-grep', toolCallId: 'c1', state: 'input-available', input: {} }),
    ).toBe('grep')
    expect(toolTitleOf(undefined)).toBe('')
  })
})

describe('toolGroupSummaryOf', () => {
  const bash = samples.bash
  const read = samples.read
  const edit = samples.edit

  test('counts what a group did and what failed', () => {
    const items = [
      partOf({ name: 'bash', input: bash.input, output: bash.output }),
      partOf({ name: 'bash', input: bash.input, output: bash.output }),
      partOf({ name: 'bash', input: bash.input, output: bash.output }),
      partOf({ name: 'read', input: read.input, output: read.output }),
      partOf({ name: 'edit', input: edit.input, output: edit.output }),
      {
        type: 'tool-bash',
        toolCallId: 'c9',
        state: 'output-error',
        input: bash.input,
        errorText: 'exit 1',
      },
    ]
    expect(toolGroupSummaryOf(items)).toBe('ran 4 commands, read 1 file, edited 1 file, 1 failed')
  })

  test('uses singulars, groups every category and counts stored rows', () => {
    const items = [
      partOf({ name: 'bash', input: bash.input, output: bash.output }),
      partOf({ name: 'read', input: read.input, output: read.output }),
      rowOf({ type: 'tool-called', callId: 'c1', name: 'write', input: samples.write.input }),
      rowOf({ type: 'tool-result', callId: 'c2', name: 'edit', error: { message: 'no match' } }),
      partOf({
        name: 'web_search',
        input: samples.web_search.input,
        output: samples.web_search.output,
      }),
      partOf({
        name: 'web_fetch',
        input: samples.web_fetch.input,
        output: samples.web_fetch.output,
      }),
      partOf({
        name: 'agent_spawn',
        input: samples.agent_spawn.input,
        output: samples.agent_spawn.output,
      }),
      rowOf({ type: 'tool-called', callId: 'c3', name: 'mcp__github__search_code', input: {} }),
    ]
    expect(toolGroupSummaryOf(items)).toBe(
      'ran 1 command, read 1 file, wrote 1 file, edited 1 file, searched the web 1 time, fetched 1 page, spawned 1 sub-agent, called 1 tool, 1 failed',
    )
  })

  test('has an empty summary for no calls and skips the finish call', () => {
    expect(toolGroupSummaryOf([])).toBe('')
    expect(
      toolGroupSummaryOf([
        partOf({ name: 'final_answer', input: samples.final_answer.input, output: {} }),
      ]),
    ).toBe('')
  })
})
