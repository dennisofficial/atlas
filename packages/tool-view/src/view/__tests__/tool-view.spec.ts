import { describe, expect, it } from 'bun:test'

import { ECallState } from '../../tool-runs'
import { classify } from '../../tools/classify'
import { ECallKind } from '../../tools/call-kind'
import { EDetail, EGather, EToolClass } from '../../tools/kinds'
import { CWD } from '../../tools/__tests__/fixture'
import { aCall, aShell } from '../../tools/__tests__/fixture'
import { cloudTextOf } from '../../format/cloud'
import { EPathAction, ETargetKind } from '../target'
import { elapsedOf, toolViewOf } from '../tool-view'
import { toolSegmentsOf } from '../segments'
import { toolSummaryOf } from '../summary'
import { ETone } from '../types'

const at = '2026-08-29T00:00:00.000Z'
const later = '2026-08-29T00:00:04.000Z'

const withClock = (call: ReturnType<typeof aCall>): ReturnType<typeof aCall> => ({
  ...call,
  at,
  settledAt: later,
})

const viewOf = (call: ReturnType<typeof aCall>) => toolViewOf({ call, cwd: CWD })

const readings = (): ReturnType<typeof aCall>[] => [
  aCall({ name: 'read', input: { path: `${CWD}/src/ui/theme.ts` }, output: { lines: 210 } }),
  aCall({ name: 'grep', input: { pattern: 'useClickRegion' }, output: { matches: ['a', 'b'] } }),
  aCall({ name: 'glob', input: { pattern: '**/*.ts' }, output: { paths: ['a.ts'] } }),
  aCall({ name: 'web_search', input: { query: 'bun test' }, output: { results: [{}, {}] } }),
  aCall({ name: 'skill', output: { name: 'atlas' }, modelText: 'one\ntwo' }),
  aCall({ name: 'task_write', output: { tasks: [{}, {}] } }),
  aShell({ command: 'bun test', stdout: ' 12 pass\n 1 fail\n' }),
  aShell({ command: 'git push origin main' }),
  aCall({
    name: 'edit',
    input: { path: `${CWD}/src/a.ts` },
    output: {
      path: `${CWD}/src/a.ts`,
      diff: '--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,1 +1,1 @@\n-before\n+after\n',
    },
  }),
  aCall({ name: 'mcp__paper__get_guide', output: { text: 'read' } }),
  aCall({ name: 'shell_output', input: { shellId: 'bash-3' }, output: { text: 'a\n' } }),
  aCall({
    name: 'write',
    input: { path: `${CWD}/src/b.ts`, content: 'x' },
    output: { created: true, bytes: 5 },
  }),
  aCall({ name: 'agent_spawn', output: { agentType: 'builder' } }),
  aCall({ name: 'unknown_tool', output: {} }),
  aCall({ name: 'edit', input: { path: `${CWD}/x.ts` }, state: ECallState.Denied, note: 'no' }),
  aCall({ name: 'read', input: { path: `${CWD}/y.ts` }, state: ECallState.AwaitingApproval }),
]

describe('toolViewOf', () => {
  it('rebuilds every row Cloud draws, from the view alone', () => {
    for (const call of readings()) {
      const view = viewOf(call)
      const reading = classify({ call, cwd: CWD })

      expect(cloudTextOf(view)).toEqual({
        line: reading.line,
        alone: reading.alone,
        note: reading.note,
      })
      expect(view.class).toBe(reading.klass)
      expect(view.gather).toBe(reading.gather)
      expect(view.metric).toBe(reading.metric)
      expect(view.failed).toBe(reading.failed)
      expect(view.detail.kind).toBe(reading.detail)
    }
  })

  it('carries the kind a row draws its icon from', () => {
    expect(viewOf(aShell({ command: 'ls' })).kind).toBe(ECallKind.Shell)
    expect(viewOf(aCall({ name: 'grep', input: { pattern: 'x' } })).kind).toBe(ECallKind.Search)
  })

  it('measures the call in milliseconds and stays open while it runs', () => {
    expect(elapsedOf(withClock(aCall({ name: 'read' })))).toBe(4000)
    expect(elapsedOf(aCall({ name: 'read', state: ECallState.Pending }))).toBeNull()
  })

  it('tones a failure, a denial and a running call apart', () => {
    expect(viewOf(aCall({ name: 'read', state: ECallState.Failed, note: 'boom' })).tone).toBe(
      ETone.Error,
    )
    expect(viewOf(aCall({ name: 'read', state: ECallState.Denied, note: 'no' })).tone).toBe(
      ETone.Denied,
    )
    expect(viewOf(aCall({ name: 'read', state: ECallState.Pending })).tone).toBe(ETone.Running)
    expect(viewOf(aCall({ name: 'read' })).tone).toBe(ETone.Ok)
  })

  it('gives the diff as a parsed file, not as text', () => {
    const edit = readings().find((call) => call.name === 'edit')
    const view = viewOf(edit ?? aCall({ name: 'edit' }))

    expect(view.detail.kind).toBe(EDetail.Diff)
    expect(view.detail.path).toBe('src/a.ts')
    expect(view.detail.added).toBe(1)
    expect(view.detail.removed).toBe(1)
    expect(view.detail.diff?.hunks.length).toBe(1)
  })

  it('gives a command its output lines and exit code', () => {
    const broken = aShell({ command: 'nixify --frobnicate', stdout: 'boom', exitCode: 1 })
    const view = viewOf(broken)

    expect(view.detail.command).toBe('nixify --frobnicate')
    expect(view.detail.exitCode).toBe(1)
    expect(view.detail.lines).toEqual(['boom'])
  })

  it('names the MCP server and tool, not the roster key', () => {
    const view = viewOf(aCall({ name: 'mcp__paper__get_guide' }))

    expect(view.mcp).toEqual({ server: 'Paper', key: 'paper', tool: 'Get guide' })
    expect(view.class).toBe(EToolClass.External)
  })

  it('keeps the thread a call belongs to', () => {
    const call = { ...aCall({ name: 'read', input: { path: 'a.ts' } }), threadId: 'child-thread' }
    expect(toolViewOf({ call }).threadId).toBe('child-thread')
  })

  it('falls back to the caller cwd when the stored cwd is unknown', () => {
    const call = { ...aCall({ name: 'read', input: { path: '/repo/a.ts' } }), cwd: '' }
    expect(toolViewOf({ call, cwd: '/repo' }).target).toEqual({
      kind: ETargetKind.Path,
      value: 'a.ts',
      action: EPathAction.Read,
    })
    expect(toolViewOf({ call, cwd: '/repo' }).path).toBe('a.ts')
  })

  it('keeps the filePath alias a pending edit carries', () => {
    const call = aCall({
      name: 'edit',
      input: { filePath: '/repo/a.ts', oldString: 'a', newString: 'b' },
      state: ECallState.Pending,
    })
    expect(toolViewOf({ call, cwd: '/repo' }).path).toBe('a.ts')
  })

  it('keeps an unnamed memory target as data rather than English', () => {
    const view = viewOf(aCall({ name: 'write_memory', input: {} }))
    expect(JSON.stringify(view.target)).not.toContain('a memory')
    expect(cloudTextOf(view).line).toBe('Remembered a memory')
  })

  it('keeps an unnamed agent target as data rather than English', () => {
    const view = viewOf(aCall({ name: 'agent_spawn', output: {} }))
    expect(JSON.stringify(view.target)).not.toContain('a sub-agent')
    expect(cloudTextOf(view).line).toBe('Spawned a sub-agent')
  })

  it('reads the prose a prebuilt tool carries inside its output', () => {
    const view = viewOf(
      aCall({
        name: 'read',
        input: { path: 'a.ts' },
        output: { path: 'a.ts', lines: 1, truncated: false, modelText: '1\tconst a = 1' },
      }),
    )
    expect(view.detail.lines).toEqual(['1\tconst a = 1'])
  })

  it('reads a plain string result as the body', () => {
    const view = viewOf(aCall({ name: 'weather', input: {}, output: 'sunny' }))
    expect(view.detail.lines).toEqual(['sunny'])
  })

  it('marks a call the tool itself failed as failed', () => {
    const view = viewOf(aCall({ name: 'grep', input: { pattern: 'x' }, state: ECallState.Failed }))
    expect(view.failed).toBe(true)
  })
})

describe('the formatter reads only the view', () => {
  it('builds the sentence and measure from gather and metric alone', () => {
    const segments = toolSegmentsOf({
      calls: [
        aCall({ name: 'read', input: { path: `${CWD}/a.ts` }, output: { lines: 10 } }),
        aCall({ name: 'read', input: { path: `${CWD}/b.ts` }, output: { lines: 20 } }),
        aCall({ name: 'grep', input: { pattern: 'x' }, output: { matches: ['a'] } }),
      ],
    })
    const sentence = segments[0]

    expect(sentence?.kind).toBe('sentence')
    expect(sentence?.kind === 'sentence' ? sentence.views.map((view) => view.gather) : []).toEqual([
      EGather.Read,
      EGather.Read,
      EGather.Search,
    ])
  })
})

describe('toolSegmentsOf', () => {
  it('leaves a failure out of the sentence, where it fell', () => {
    const segments = toolSegmentsOf({
      calls: [
        aCall({ name: 'read', input: { path: `${CWD}/a.ts` }, output: { lines: 1 } }),
        aShell({ command: 'nixify', exitCode: 1 }),
        aCall({ name: 'read', input: { path: `${CWD}/b.ts` }, output: { lines: 1 } }),
      ],
    })

    expect(segments.map((segment) => segment.kind)).toEqual(['alone', 'alone', 'alone'])
  })

  it('draws a group of one as itself', () => {
    const segments = toolSegmentsOf({
      calls: [aCall({ name: 'read', input: { path: `${CWD}/a.ts` }, output: { lines: 1 } })],
    })

    expect(segments[0]?.kind).toBe('alone')
  })

  it('merges two diffs of one file', () => {
    const diff = '--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,1 +1,1 @@\n-a\n+b\n'
    const edit = (marker: string) =>
      aCall({
        name: 'edit',
        input: { path: `${CWD}/src/a.ts` },
        output: { path: `${CWD}/src/a.ts`, diff: diff.replace('+b', `+${marker}`) },
      })

    const segments = toolSegmentsOf({ calls: [edit('c'), edit('d')] })

    expect(segments.map((segment) => segment.kind)).toEqual(['merged'])
  })
})

describe('toolSummaryOf', () => {
  it('counts actions, distinct files, failures and live work', () => {
    const summary = toolSummaryOf([
      aCall({ name: 'read', input: { path: `${CWD}/a.ts` } }),
      aCall({ name: 'read', input: { path: `${CWD}/a.ts` } }),
      aCall({ name: 'edit', input: { path: `${CWD}/b.ts` } }),
      aCall({ name: 'bash', input: { command: 'bun test' }, output: { exitCode: 1 } }),
      aCall({ name: 'read', input: { path: `${CWD}/c.ts` }, state: ECallState.Pending }),
      aCall({ name: 'edit', input: { path: `${CWD}/d.ts` }, state: ECallState.Denied, note: 'no' }),
    ])

    expect(summary.calls).toBe(6)
    expect(summary.executed).toBe(4)
    expect(summary.distinctFiles).toBe(4)
    expect(summary.failures).toBe(1)
    expect(summary.live).toBe(true)
    expect(summary.actions.find((action) => action.action === 'read')).toEqual({
      action: 'read',
      calls: 3,
      files: ['/repo/a.ts', '/repo/c.ts'],
    })
  })
})
