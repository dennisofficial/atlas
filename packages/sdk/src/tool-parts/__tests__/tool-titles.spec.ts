import { describe, expect, test } from 'bun:test'

import { applyEventPolicyToRows } from '../../event-policy'
import { toolGroupSummaryOf, toolTitleOf } from '../index'
import { names, partOf, rowOf, samples } from './tool-parts-fixture'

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

  test('does not count a denied call as a failed execution', () => {
    expect(
      toolGroupSummaryOf([
        { type: 'tool-bash', toolCallId: 'c1', state: 'output-denied', input: bash.input },
      ]),
    ).toBe('ran 1 command')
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

  test('counts a stored call and its result once', () => {
    expect(
      toolGroupSummaryOf([
        rowOf({ type: 'tool-called', callId: 'c1', name: 'read', input: { path: '/x' } }),
        {
          ...rowOf({
            type: 'tool-result',
            callId: 'c1',
            name: 'read',
            output: { path: '/x', lines: 1, truncated: false },
          }),
          id: 'e2',
          seq: 2,
        },
      ]),
    ).toBe('read 1 file')
  })

  test('scopes a call id to its thread', () => {
    expect(
      toolGroupSummaryOf([
        {
          ...rowOf({ type: 'tool-called', callId: 'c1', name: 'read', input: { path: '/a' } }),
          threadId: 't1',
        },
        {
          ...rowOf({ type: 'tool-called', callId: 'c1', name: 'read', input: { path: '/b' } }),
          threadId: 't2',
          id: 'e2',
          seq: 2,
        },
      ]),
    ).toBe('read 2 files')
  })

  test('titles a summarised policy input with its summary', () => {
    const rows = applyEventPolicyToRows({
      rows: [
        rowOf({ type: 'tool-called', callId: 'c1', name: 'bash', input: { command: 'secret' } }),
      ] as Parameters<typeof applyEventPolicyToRows>[0]['rows'],
      policy: { includeToolInputs: () => ({ summary: 'ran the build' }) },
    })
    expect(toolTitleOf(rows[0])).toBe('ran the build')
  })

  test('titles a string policy replacement with that string', () => {
    const rows = applyEventPolicyToRows({
      rows: [
        rowOf({ type: 'tool-called', callId: 'c1', name: 'bash', input: { command: 'secret' } }),
      ] as Parameters<typeof applyEventPolicyToRows>[0]['rows'],
      policy: { includeToolInputs: () => 'ran the build' },
    })
    expect(toolTitleOf(rows[0])).toBe('ran the build')
  })
})
