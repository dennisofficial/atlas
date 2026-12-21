import { describe, expect, it } from 'bun:test'

import { toCallId } from '@dltech/atlas-core'

import { ECallState, type ToolCall } from '../tool-runs'
import { EWorkAction, workCallOf } from '../work-call'
import { EWorkStep, failuresLabelOf, workSummaryOf, type WorkStep } from '../work-summary'

const CWD = '/repo'

let next = 0

const callOf = (args: {
  name: string
  input?: Record<string, unknown>
  output?: Record<string, unknown>
  state?: ECallState
}): ToolCall => {
  next += 1
  return {
    callId: toCallId(`call-${next}`),
    name: args.name,
    input: args.input ?? {},
    output: args.output ?? {},
    modelText: '',
    state: args.state ?? ECallState.Ok,
    note: args.state === ECallState.Failed ? 'boom' : null,
    at: null,
    settledAt: null,
    attachments: [],
  }
}

const step = (call: ToolCall): WorkStep => ({
  kind: EWorkStep.Call,
  call: workCallOf({ call, cwd: CWD }),
})

const thought = (live = false): WorkStep => ({ kind: EWorkStep.Thought, live })

const read = (path: string) => step(callOf({ name: 'read', input: { path: `${CWD}/${path}` } }))
const edit = (path: string) => step(callOf({ name: 'edit', input: { path: `${CWD}/${path}` } }))
const bash = (command: string, extra: { state?: ECallState; exitCode?: number } = {}) =>
  step(
    callOf({
      name: 'bash',
      input: { command, description: 'Run it' },
      output: { command, exitCode: extra.exitCode ?? 0, stdout: '' },
      ...(extra.state === undefined ? {} : { state: extra.state }),
    }),
  )
const grep = (pattern: string) => step(callOf({ name: 'grep', input: { pattern } }))
const webSearch = () => step(callOf({ name: 'web_search', input: { query: 'bun test' } }))

describe('workSummaryOf', () => {
  it('names the actions of a segment in the order they happened', () => {
    const summary = workSummaryOf([read('a.ts'), read('b.ts'), bash('bun test')])
    expect(summary.actions).toBe('Read 2 files, ran 1 command')
    expect(summary.failures).toBe(0)
    expect(summary.live).toBeNull()
  })

  it('counts unique files for reads and edits', () => {
    const summary = workSummaryOf([edit('a.ts'), edit('a.ts'), edit('b.ts'), read('a.ts')])
    expect(summary.actions).toBe('Changed 2 files, read 1 file')
  })

  it('shows at most two actions, edits and commands first, then the rest as other actions', () => {
    const summary = workSummaryOf([
      read('a.ts'),
      grep('foo'),
      webSearch(),
      bash('bun test'),
      edit('a.ts'),
    ])
    expect(summary.actions).toBe('Ran 1 command, changed 1 file and 3 other actions')
  })

  it('picks reads before searches and web when there are no edits or commands', () => {
    const summary = workSummaryOf([webSearch(), grep('foo'), grep('bar'), read('a.ts')])
    expect(summary.actions).toBe('Searched the code 2 times, read 1 file and 1 other action')
  })

  it('says one search without a count', () => {
    expect(workSummaryOf([webSearch()]).actions).toBe('Searched the web')
  })

  it('calls an agent-browser command a browser action', () => {
    const summary = workSummaryOf([bash('agent-browser open http://localhost:3000')])
    expect(summary.actions).toBe('Used the browser')
  })

  it('counts the browser tool as browser work, not as an unknown tool', () => {
    const browsing = step(
      callOf({
        name: 'browser',
        input: { action: 'click' },
        output: { ok: true, message: 'clicked', host: 'dashboard.stripe.com' },
      }),
    )
    expect(workSummaryOf([browsing]).actions).toBe('Used the browser')
    const running = step(
      callOf({ name: 'browser', input: { action: 'click' }, state: ECallState.Pending }),
    )
    expect(workSummaryOf([running]).live).toBe('Using the browser')
  })

  it('says Thought for a segment of reasoning alone, and ignores reasoning beside tools', () => {
    expect(workSummaryOf([thought(), thought()]).actions).toBe('Thought')
    expect(workSummaryOf([thought(), read('a.ts')]).actions).toBe('Read 1 file')
    expect(workSummaryOf([]).actions).toBe('')
  })

  it('counts a failed call and a command that exited non-zero', () => {
    const summary = workSummaryOf([
      bash('bun test', { exitCode: 1 }),
      step(callOf({ name: 'read', input: { path: 'x' }, state: ECallState.Failed })),
      read('a.ts'),
    ])
    expect(summary.failures).toBe(2)
    expect(failuresLabelOf(summary.failures)).toBe('2 failed')
  })

  it('names the running tool while the segment runs', () => {
    const running = bash('cd /repo && bun test packages/client', { state: ECallState.Pending })
    expect(workSummaryOf([read('a.ts'), running]).live).toBe('Running bun test packages/client')
    const reading = step(
      callOf({
        name: 'read',
        input: { path: `${CWD}/src/turn-fold.ts` },
        state: ECallState.Pending,
      }),
    )
    expect(workSummaryOf([reading]).live).toBe('Reading turn-fold.ts')
    expect(workSummaryOf([read('a.ts'), thought(true)]).live).toBe('Thinking')
  })
})

describe('workCallOf', () => {
  it('reads the action and path of a call relative to its directory', () => {
    const call = workCallOf({
      call: callOf({ name: 'write', input: { file_path: '/repo/x.ts' } }),
      cwd: CWD,
    })
    expect(call.action).toBe(EWorkAction.Edit)
    expect(call.path).toBe('x.ts')
  })

  it('labels a running web call, search and unknown tool in plain words', () => {
    const live = (name: string, input: Record<string, unknown>) =>
      workCallOf({ call: callOf({ name, input, state: ECallState.Pending }), cwd: CWD }).live
    expect(live('web_fetch', { url: 'https://www.example.com/docs/' })).toBe(
      'Reading example.com/docs',
    )
    expect(live('grep', { pattern: 'workHint' })).toBe('Searching for workHint')
    expect(live('advisor', {})).toBe('Asking the advisor')
    expect(live('frobnicate', {})).toBe('Using frobnicate')
  })
})
