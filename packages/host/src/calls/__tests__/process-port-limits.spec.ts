import { describe, expect, it } from 'bun:test'

import { ECallStatus, EExecOutcome, type CallOp, type CallResult } from '@dltech/atlas-protocol'

import { DaemonProcessPort } from '../..'

const LIMIT = 10

const timedOut: CallResult = {
  status: ECallStatus.Ok,
  op: 'exec',
  value: { exitCode: 0, signal: null, outcome: EExecOutcome.TimedOut, outputBytes: 0 },
}

type Invoke = {
  op: CallOp
  signal?: AbortSignal | undefined
  onOutput?: ((bytes: Uint8Array) => void) | undefined
}

const portOf = (args: { capabilities: readonly string[]; invokes: Invoke[] }): DaemonProcessPort =>
  new DaemonProcessPort({
    calls: {
      invoke: (request) => {
        args.invokes.push(request)
        return Promise.resolve(timedOut)
      },
    },
    capabilities: () => args.capabilities,
  })

const chunk = (size: number): Uint8Array => new Uint8Array(size).fill(97)

describe('a spawn that carries a timeout and an output limit', () => {
  it('sends both to a daemon that declares the output limit', () => {
    const invokes: Invoke[] = []
    const port = portOf({ capabilities: ['exec.output-limit'], invokes })
    port.spawn({ cmd: ['rg', 'needle'], cwd: '/', timeoutMs: 120_000, outputLimitBytes: LIMIT })

    expect(invokes[0]?.op).toEqual({
      op: 'exec',
      argv: ['rg', 'needle'],
      cwd: '/',
      timeoutMs: 120_000,
      outputLimitBytes: LIMIT,
    })
  })

  it('keeps the limit off the wire to a daemon that does not declare it', () => {
    const invokes: Invoke[] = []
    const port = portOf({ capabilities: [], invokes })
    port.spawn({ cmd: ['rg', 'needle'], cwd: '/', timeoutMs: 5_000, outputLimitBytes: LIMIT })

    expect(invokes[0]?.op).toEqual({
      op: 'exec',
      argv: ['rg', 'needle'],
      cwd: '/',
      timeoutMs: 5_000,
    })
  })

  it('clips the output it forwards to the limit while the daemon holds the cap', async () => {
    const invokes: Invoke[] = []
    const port = portOf({ capabilities: ['exec.output-limit'], invokes })
    const handle = port.spawn({ cmd: ['rg', 'needle'], cwd: '/', outputLimitBytes: LIMIT })

    invokes[0]?.onOutput?.(chunk(8))
    invokes[0]?.onOutput?.(chunk(8))
    invokes[0]?.onOutput?.(chunk(8))

    expect(await new Response(handle.stdout).text()).toBe('a'.repeat(LIMIT))
    expect(invokes[0]?.signal?.aborted).toBe(false)
  })

  it('terminates a daemon that ignores the limit once its output passes it', async () => {
    const invokes: Invoke[] = []
    const port = portOf({ capabilities: [], invokes })
    const handle = port.spawn({ cmd: ['rg', 'needle'], cwd: '/', outputLimitBytes: LIMIT })

    invokes[0]?.onOutput?.(chunk(6))
    invokes[0]?.onOutput?.(chunk(6))
    invokes[0]?.onOutput?.(chunk(6))

    expect(await new Response(handle.stdout).text()).toBe('a'.repeat(LIMIT))
    expect(invokes[0]?.signal?.aborted).toBe(true)
  })

  it('terminates a daemon that ignores the limit at the cap itself', async () => {
    const invokes: Invoke[] = []
    const port = portOf({ capabilities: [], invokes })
    const handle = port.spawn({ cmd: ['rg', 'needle'], cwd: '/', outputLimitBytes: LIMIT })

    invokes[0]?.onOutput?.(chunk(LIMIT))

    expect(await new Response(handle.stdout).text()).toBe('a'.repeat(LIMIT))
    expect(invokes[0]?.signal?.aborted).toBe(true)
  })

  it('answers exit code 124 for a timeout even when the result carries an exit code', async () => {
    const invokes: Invoke[] = []
    const port = portOf({ capabilities: [], invokes })
    const handle = port.spawn({ cmd: ['rg', 'needle'], cwd: '/', timeoutMs: LIMIT })

    expect(await handle.exited).toBe(124)
  })
})
