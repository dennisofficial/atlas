import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterAll, describe, expect, test } from 'bun:test'

import { ETurnStatus } from '@dltech/atlas-agent'
import { toThreadId } from '@dltech/atlas-core'

import { laneDraftOf } from '../lanes'
import { sqliteRuntime } from '../runtime/backends'

const CHILD = join(import.meta.dir, 'runtime-fixtures', 'child.ts')
const CWD = join(import.meta.dir, '..')
const LEASE_MS = 3_000
const STEP_TIMEOUT_MS = 20_000
const TESTS = mkdtempSync(join(tmpdir(), 'atlas-runtime-faults-'))

afterAll(() => {
  rmSync(TESTS, { recursive: true, force: true })
})

type ScenarioName = 'crash-in-tool' | 'crash-at-next-step' | 'complete' | 'resume'

type ChildArgs = {
  scenario: ScenarioName
  mode: 'drive' | 'resume'
  dir: string
  db: string
  thread: string
  tool?: string
}

type SummaryEvent = {
  type: string
  callId: string | undefined
  name: string | undefined
  interrupted: boolean | undefined
  text: string
  inboxId: number | undefined
}

type Summary = {
  scenario: string
  statuses: string[]
  texts: (string | undefined)[]
  requests: number
  requestTexts: string[]
  events: SummaryEvent[]
  effectLines: string[]
}

type Child = Bun.ReadableSubprocess

const argsOf = (args: ChildArgs): string[] => [
  '--scenario',
  args.scenario,
  '--mode',
  args.mode,
  '--dir',
  args.dir,
  '--db',
  args.db,
  '--thread',
  args.thread,
  '--leaseMs',
  String(args.mode === 'resume' ? 15_000 : LEASE_MS),
  ...(args.tool === undefined ? [] : ['--tool', args.tool]),
]

const spawnChild = (args: ChildArgs): Child =>
  Bun.spawn({
    cmd: [process.execPath, CHILD, ...argsOf(args)],
    cwd: CWD,
    stdout: 'pipe',
    stderr: 'pipe',
    env: { ...process.env },
  })

const waitForReady = async (child: Child): Promise<void> => {
  const reader = child.stdout.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error('timed out waiting for child READY')),
      STEP_TIMEOUT_MS,
    )
  })
  const scan = async (): Promise<void> => {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) throw new Error('child stream ended before READY')
      buffer += decoder.decode(value, { stream: true })
      let newline = buffer.indexOf('\n')
      while (newline !== -1) {
        const line = buffer.slice(0, newline)
        buffer = buffer.slice(newline + 1)
        if (line === 'READY') return
        newline = buffer.indexOf('\n')
      }
    }
  }
  const scanning = scan()
  scanning.catch(() => {})
  try {
    await Promise.race([scanning, timeout])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
    await reader.cancel().catch(() => {})
  }
}

const collect = async (child: Child): Promise<{ code: number; stdout: string; stderr: string }> => {
  const code = await child.exited
  const [stdout, stderr] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ])
  return { code, stdout, stderr }
}

const runChild = async (args: ChildArgs): Promise<Summary> => {
  const child = spawnChild(args)
  try {
    const run = await collect(child)
    const line = run.stdout
      .split('\n')
      .filter((entry) => entry.startsWith('RESULT '))
      .at(-1)
    if (line === undefined) {
      throw new Error(`child printed no RESULT (exit ${run.code})\n${run.stdout}\n${run.stderr}`)
    }
    return JSON.parse(line.slice('RESULT '.length)) as Summary
  } finally {
    child.kill('SIGKILL')
    await child.exited
  }
}

const killAndWait = async (child: Child): Promise<void> => {
  child.kill('SIGKILL')
  await child.exited
}

const afterLease = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, LEASE_MS + 250))

const countOf = (events: readonly SummaryEvent[], type: string): number =>
  events.filter((event) => event.type === type).length

const resultsOf = (events: readonly SummaryEvent[], callId: string): readonly SummaryEvent[] =>
  events.filter((event) => event.type === 'tool-result' && event.callId === callId)

const callsOf = (events: readonly SummaryEvent[], name: string): readonly SummaryEvent[] =>
  events.filter((event) => event.type === 'tool-called' && event.name === name)

const effectsOf = (summary: Summary, prefix: string): readonly string[] =>
  summary.effectLines.filter((line) => line.startsWith(prefix))

const mentions = (summary: Summary, text: string): boolean =>
  summary.requestTexts.some((request) => request.includes(text))

describe('durable runtime faults', () => {
  test('a turn killed inside a tool resumes with an interrupted outcome and never repeats the effect', async () => {
    const dir = mkdtempSync(join(TESTS, 'in-tool-'))
    const db = join(dir, 'threads.db')
    const child = spawnChild({
      scenario: 'crash-in-tool',
      mode: 'drive',
      dir,
      db,
      thread: 'fault-in-tool',
      tool: 'effect_write',
    })
    try {
      await waitForReady(child)
    } finally {
      await killAndWait(child)
    }
    await afterLease()

    const resumed = await runChild({
      scenario: 'resume',
      mode: 'resume',
      dir,
      db,
      thread: 'fault-in-tool',
      tool: 'effect_write',
    })

    const results = resultsOf(resumed.events, 'c1')
    expect(results).toHaveLength(1)
    expect(results[0]?.interrupted).toBe(true)
    expect(callsOf(resumed.events, 'effect_write')).toHaveLength(1)
    expect(effectsOf(resumed, 'effect_write')).toHaveLength(1)
    expect(resumed.requests).toBe(1)
    expect(resumed.statuses).toEqual([ETurnStatus.Completed])
    expect(resumed.texts).toEqual(['recovered'])
  }, 60_000)

  test('a turn killed at the step after a completed tool keeps that tool single-shot and drains the inbox once', async () => {
    const dir = mkdtempSync(join(TESTS, 'next-step-'))
    const db = join(dir, 'threads.db')
    const thread = 'fault-next-step'
    const child = spawnChild({
      scenario: 'crash-at-next-step',
      mode: 'drive',
      dir,
      db,
      thread,
      tool: 'effect_incr',
    })
    try {
      await waitForReady(child)
      const runtime = sqliteRuntime({ path: db, leaseMs: LEASE_MS })
      await runtime.enqueue({ threadId: toThreadId(thread), draft: laneDraftOf('follow up') })
      await runtime.close()
    } finally {
      await killAndWait(child)
    }
    await afterLease()

    const resumed = await runChild({
      scenario: 'resume',
      mode: 'resume',
      dir,
      db,
      thread,
      tool: 'effect_incr',
    })

    const results = resultsOf(resumed.events, 'c1')
    expect(results).toHaveLength(1)
    expect(results[0]?.interrupted).not.toBe(true)
    expect(callsOf(resumed.events, 'effect_incr')).toHaveLength(1)
    expect(effectsOf(resumed, 'effect_incr')).toHaveLength(1)
    expect(countOf(resumed.events, 'user-said')).toBe(2)
    expect(resumed.requests).toBe(1)
    expect(mentions(resumed, 'follow up')).toBe(true)
    expect(resumed.statuses).toEqual([ETurnStatus.Completed])
    expect(resumed.texts).toEqual(['recovered'])
  }, 60_000)

  test('resume on a finished thread is idle and writes nothing', async () => {
    const dir = mkdtempSync(join(TESTS, 'idle-'))
    const db = join(dir, 'threads.db')
    const thread = 'fault-idle'
    const completed = await runChild({ scenario: 'complete', mode: 'drive', dir, db, thread })

    const resumed = await runChild({ scenario: 'resume', mode: 'resume', dir, db, thread })

    expect(completed.statuses.at(-1)).toBe(ETurnStatus.Completed)
    expect(resumed.statuses).toEqual([ETurnStatus.Idle])
    expect(resumed.requests).toBe(0)
    expect(resumed.events).toHaveLength(completed.events.length)
    expect(countOf(resumed.events, 'tool-result')).toBe(0)
    expect(effectsOf(resumed, 'effect_')).toHaveLength(0)
  }, 60_000)
})
