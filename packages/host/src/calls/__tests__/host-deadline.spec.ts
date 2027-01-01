import { describe, expect, it } from 'bun:test'

import { EDaemonAnswer, EProcessOutcome, type ProcessOutcome } from '@dltech/atlas-core'
import { EDaemonCapability, EExecOutcome, type HostFrame } from '@dltech/atlas-protocol'

import { DaemonProcessPort, RemoteCalls, type DaemonLinkHandlers } from '../..'
import { fakeTimers } from '../../testing'
import { markDispatched, runInCallScope } from '../call-scope'
import { HOST_DEADLINE_GRACE_MS } from '../host-deadline'

const WINDOW_MS = 60_000
const SHELL_ID = 'shell-1a2b3c4d'

const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 20; turn += 1) await Promise.resolve()
}

const rigOf = async (args: { takenOver?: boolean } = {}) => {
  const timers = fakeTimers()
  const sent: HostFrame[] = []
  let link: DaemonLinkHandlers | undefined
  let reachable = args.takenOver !== true
  const say = (frame: Record<string, unknown>): void => link?.onText(JSON.stringify(frame))
  const calls = new RemoteCalls({
    sessionId: 's-deadline',
    token: 'token',
    timers,
    onFenced: () => {},
    connector: async () => async (handlers) => {
      if (!reachable) throw new Error('unreachable')
      link = handlers
      return {
        close: () => {},
        send: (text) => {
          const frame: HostFrame = JSON.parse(text)
          sent.push(frame)
          if (frame.kind === 'ping') say({ kind: 'pong', runs: 0 })
          if (frame.kind !== 'hello') return
          say({
            kind: 'hello-reply',
            bootId: 'boot-1',
            version: 'test',
            capabilities: [EDaemonCapability.ExecDeadline],
          })
        },
      }
    },
  })
  calls.open({ epoch: 1 })
  if (args.takenOver !== true) await calls.ready()

  const settled: ProcessOutcome[] = []
  const handle = runInCallScope({
    scopeKey: 'call-1',
    body: () => {
      if (args.takenOver === true) markDispatched({ bootId: 'boot-1' })
      return new DaemonProcessPort({
        calls,
        capabilities: () => calls.daemonCapabilities(),
      }).spawn({
        cmd: ['bash', '-c', 'true'],
        cwd: '/',
        foreground: { timeoutMs: WINDOW_MS, shellId: SHELL_ID },
      })
    },
  })
  void handle.outcome?.then((outcome) => settled.push(outcome))
  await settle()

  const runs = () => sent.filter((frame) => frame.kind === 'run')
  const keyOf = (): string => {
    const run = runs()[0]
    if (run?.kind !== 'run') throw new Error('no run was sent')
    return run.key
  }
  const passMs = async (ms: number): Promise<void> => {
    for (let passed = 0; passed < ms; passed += 1_000) {
      timers.advance(1_000)
      await settle()
    }
  }
  return {
    calls,
    sent,
    settled,
    runs,
    say,
    keyOf,
    passMs,
    drop: async () => {
      link?.onClose(1006, 'Connection ended')
      await settle()
    },
    cutOff: () => {
      reachable = false
    },
    heal: () => {
      reachable = true
    },
  }
}

const lostOf = (execKey: string): ProcessOutcome => ({
  kind: EProcessOutcome.Unreachable,
  shellId: SHELL_ID,
  execKey,
  mayHaveStarted: true,
})

describe('a foreground command whose result never comes back', () => {
  it('stops waiting after the window and the grace, however often the link comes back', async () => {
    const rig = await rigOf()
    rig.say({ kind: 'run-reply', key: rig.keyOf(), state: 'running' })

    for (let second = 0; second < (WINDOW_MS + HOST_DEADLINE_GRACE_MS) / 1_000 - 1; second += 1) {
      await rig.drop()
      await rig.passMs(1_000)
    }
    expect(rig.settled).toEqual([])
    await rig.passMs(1_000)

    expect(rig.runs().length).toBeGreaterThan(5)
    expect(rig.settled).toEqual([lostOf(rig.keyOf())])
    rig.calls.close()
  })

  it('never sends the command again after it stopped waiting, and does not cancel it', async () => {
    const rig = await rigOf()
    rig.cutOff()
    await rig.drop()
    await rig.passMs(WINDOW_MS + HOST_DEADLINE_GRACE_MS)
    expect(rig.settled).toEqual([lostOf(rig.keyOf())])
    const runsBefore = rig.runs().length

    rig.heal()
    await rig.passMs(20_000)

    expect(rig.calls.linked()).toBe(true)
    expect(rig.runs()).toHaveLength(runsBefore)
    expect(rig.sent.filter((frame) => frame.kind === 'cancel')).toEqual([])
    rig.calls.close()
  })

  it('asks the daemon what became of the command, and answers every asker', async () => {
    const rig = await rigOf()
    const key = rig.keyOf()
    const asked = [rig.calls.answerOf({ key }), rig.calls.answerOf({ key })]
    await settle()
    rig.say({ kind: 'answered', key, state: EDaemonAnswer.Running })

    expect(await Promise.all(asked)).toEqual([EDaemonAnswer.Running, EDaemonAnswer.Running])
    rig.calls.close()
  })

  it('has no answer while the link stays down', async () => {
    const rig = await rigOf()
    rig.cutOff()
    await rig.drop()
    const asked = rig.calls.answerOf({ key: rig.keyOf() })
    await rig.passMs(61_000)

    expect(await asked).toBe('unavailable')
    rig.calls.close()
  })

  it('gives a command the daemon accepted late its whole window', async () => {
    const rig = await rigOf()
    await rig.passMs(50_000)
    rig.say({ kind: 'run-reply', key: rig.keyOf(), state: 'running' })
    await rig.passMs(WINDOW_MS)
    expect(rig.settled).toEqual([])

    rig.say({
      kind: 'result',
      key: rig.keyOf(),
      result: {
        status: 'ok',
        op: 'exec',
        value: {
          exitCode: null,
          signal: null,
          outcome: EExecOutcome.Backgrounded,
          outputBytes: 0,
          shellId: SHELL_ID,
        },
      },
    })
    await settle()

    expect(rig.settled).toEqual([{ kind: EProcessOutcome.Backgrounded, shellId: SHELL_ID }])
    await rig.passMs(2 * WINDOW_MS)
    expect(rig.settled).toHaveLength(1)
    rig.calls.close()
  })

  it('waits no longer for a command that printed only at the start', async () => {
    const rig = await rigOf()
    rig.say({ kind: 'run-reply', key: rig.keyOf(), state: 'running' })
    rig.say({
      kind: 'output',
      key: rig.keyOf(),
      offset: 0,
      bytes: Buffer.from('starting').toString('base64'),
    })

    await rig.passMs(WINDOW_MS + HOST_DEADLINE_GRACE_MS)

    expect(rig.settled).toEqual([lostOf(rig.keyOf())])
    rig.calls.close()
  })

  it('keeps track of a command that a host took over while the link was down', async () => {
    const rig = await rigOf({ takenOver: true })

    await rig.passMs(WINDOW_MS + HOST_DEADLINE_GRACE_MS)

    expect(rig.settled).toEqual([lostOf('call-1.0')])
    rig.calls.close()
  })

  it('bounds a taken-over command whose link comes up late and keeps dropping', async () => {
    const rig = await rigOf({ takenOver: true })
    await rig.passMs(5_000)
    rig.heal()
    for (let second = 0; second < (2 * (WINDOW_MS + HOST_DEADLINE_GRACE_MS)) / 1_000; second += 1) {
      await rig.passMs(1_000)
      await rig.drop()
    }

    expect(rig.settled).toEqual([lostOf('call-1.0')])
    rig.calls.close()
  })

  it('keeps waiting while output still arrives', async () => {
    const rig = await rigOf()
    rig.say({ kind: 'run-reply', key: rig.keyOf(), state: 'running' })
    await rig.passMs(WINDOW_MS + 5_000)
    rig.say({
      kind: 'output',
      key: rig.keyOf(),
      offset: 0,
      bytes: Buffer.from('compiling').toString('base64'),
    })

    await rig.passMs(HOST_DEADLINE_GRACE_MS)
    expect(rig.settled).toEqual([])
    await rig.passMs(HOST_DEADLINE_GRACE_MS)
    expect(rig.settled).toEqual([lostOf(rig.keyOf())])
    rig.calls.close()
  })
})
