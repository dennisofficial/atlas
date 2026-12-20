import type { RecordEvent } from '@dltech/atlas-core'
import { EWebSearchBackend } from '@dltech/atlas-core'

import { EPageFormat } from '@dltech/atlas-plugin-web/pod'

import type { ToolInputOf, ToolName, ToolOutputOf } from '../index'

export const rowOf = (body: object): RecordEvent =>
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

export type Sample<K extends ToolName> = {
  input: ToolInputOf<K>
  output: ToolOutputOf<K>
  title: string
}

export const samples = {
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
    output: {
      path: '/workspace/README.md',
      created: true,
      bytes: 5,
      diff: '--- /dev/null\n+++ /workspace/README.md\n+hello\n',
    },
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

export const partOf = <K extends ToolName>(args: {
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

export const names = Object.keys(samples) as ToolName[]
