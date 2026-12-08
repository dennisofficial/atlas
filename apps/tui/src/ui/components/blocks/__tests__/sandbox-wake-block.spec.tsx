import { EAuthor, EEntryKind, type SandboxWakeEntry } from '@dltech/atlas-client/transcript'
import {
  EPodPowerPhase,
  ESandboxWakeFailure,
  ESandboxWakeStage,
  ESandboxWakeState,
} from '@dltech/atlas-core'
import { ESandboxStatus } from '@dltech/atlas-protocol'
import { testRender } from '@opentui/react/test-utils'
import { afterAll, describe, expect, test } from 'bun:test'
import React from 'react'

import type { PodStartSignal } from '../../../pod-start-signal'
import { EWorkingVerb, WorkingLine } from '../../working-line'
import { SandboxWakeBlock } from '../sandbox-wake-block'

type Setup = Awaited<ReturnType<typeof testRender>>

const mounted: Setup[] = []

afterAll(() => {
  for (const setup of mounted) setup.renderer.destroy()
})

const entryOf = (extra: Partial<SandboxWakeEntry>): SandboxWakeEntry => ({
  kind: EEntryKind.SandboxWake,
  author: EAuthor.Model,
  key: 'w1',
  text: 'Waking sandbox…',
  state: ESandboxWakeState.Waking,
  provider: 'agent37',
  startedAt: '2026-11-30T10:00:00.000Z',
  stage: ESandboxWakeStage.Wake,
  sleptForMs: undefined,
  durationMs: undefined,
  reason: undefined,
  report: undefined,
  failure: undefined,
  sandboxReason: undefined,
  ...extra,
})

const signalOf = (extra: Partial<PodStartSignal>): PodStartSignal => ({
  pod: { phase: undefined, sandboxReason: undefined, agent37Status: undefined },
  retryHint: 'press /wake to retry',
  startLine: undefined,
  replacePod: false,
  ...extra,
})

const failedSignal = (): PodStartSignal =>
  signalOf({
    pod: {
      phase: EPodPowerPhase.Failed,
      sandboxReason: 'Agent37 timed out',
      agent37Status: ESandboxStatus.Failed,
    },
  })

const frameOfNode = async (node: React.ReactNode): Promise<string> => {
  const setup = await testRender(node, { width: 80, height: 12 })
  mounted.push(setup)
  await setup.flush()
  return setup.captureCharFrame()
}

const frameOf = async (args: {
  entry: SandboxWakeEntry
  expanded?: boolean
  latest?: boolean
  podStart?: PodStartSignal
}): Promise<string> =>
  frameOfNode(
    <SandboxWakeBlock
      entry={args.entry}
      width={80}
      expanded={args.expanded ?? false}
      latest={args.latest === true}
      {...(args.podStart === undefined ? {} : { podStart: args.podStart })}
    />,
  )

describe('the wake row in the TUI', () => {
  test('says the sandbox is waking while the wake runs', async () => {
    expect(await frameOf({ entry: entryOf({}) })).toContain('Waking sandbox…')
  })

  test('counts the wake from the instant the record carries', async () => {
    const startedAt = new Date(Date.now() - 12_000).toISOString()
    expect(await frameOf({ entry: entryOf({ startedAt }) })).toMatch(/Waking sandbox… \d+ s/)
  })

  test('offers to replace the pod once the wake has run two minutes', async () => {
    const slow = new Date(Date.now() - 125_000).toISOString()
    const fresh = new Date(Date.now() - 5_000).toISOString()
    expect(await frameOf({ entry: entryOf({ startedAt: slow }), latest: true })).toContain(
      'press R to replace the pod',
    )
    expect(await frameOf({ entry: entryOf({ startedAt: fresh }), latest: true })).not.toContain(
      'press R to replace the pod',
    )
  })

  test('shows the replace hint under the waking line when the signal offers it', async () => {
    const frame = await frameOfNode(
      <WorkingLine
        verb={EWorkingVerb.Waking}
        elapsedMs={125_000}
        outputTokens={0}
        interrupting={false}
        podStart={signalOf({ replacePod: true })}
      />,
    )
    expect(frame).toContain('press R to replace the pod')
  })

  test('says how long the wake took once ready', async () => {
    const frame = await frameOf({
      entry: entryOf({
        text: 'Woke sandbox in 89 s',
        state: ESandboxWakeState.Ready,
        durationMs: 89_000,
      }),
    })
    expect(frame).toContain('Woke sandbox in 89 s')
  })

  test('offers the report on a failed wake and shows it when expanded', async () => {
    const entry = entryOf({
      text: 'Sandbox wake failed',
      state: ESandboxWakeState.Failed,
      reason: 'timed out after 300 s',
      report: 'session s1',
    })

    const closed = await frameOf({ entry })
    expect(closed).toContain('Sandbox wake failed')
    expect(closed).toContain('timed out after 300 s')
    expect(closed).toContain('↵ report')
    expect(closed).not.toContain('session s1')

    const open = await frameOf({ entry, expanded: true })
    expect(open).toContain('timed out after 300 s')
    expect(open).toContain('session s1')
  })

  test('says the wake was interrupted', async () => {
    const frame = await frameOf({
      entry: entryOf({ text: 'Sandbox wake interrupted', state: ESandboxWakeState.Interrupted }),
    })
    expect(frame).toContain('Sandbox wake interrupted')
  })

  test('reads Agent37s own reason while the record still says the wake is running', async () => {
    const frame = await frameOf({
      entry: entryOf({ startedAt: new Date(Date.now() - 7_000).toISOString() }),
      latest: true,
      podStart: failedSignal(),
    })
    expect(frame).toContain("Agent37 couldn't start this pod")
    expect(frame).toContain('Agent37 timed out')
    expect(frame).toContain('Your files are safe.')
    expect(frame).toContain('press /wake to retry')
    expect(frame).not.toContain('Waking sandbox…')
  })

  test('names Atlas when its own deadline stopped the wait', async () => {
    const frame = await frameOf({
      entry: entryOf({
        text: 'Sandbox wake failed',
        state: ESandboxWakeState.Failed,
        failure: ESandboxWakeFailure.Deadline,
        durationMs: 300_000,
      }),
      latest: true,
      podStart: signalOf({}),
    })
    expect(frame).toContain('Atlas stopped waiting for the pod after 5 min 0 s')
    expect(frame).toContain('Agent37 reports the pod running')
    expect(frame).not.toContain('still starting')
    expect(frame).toContain('press /wake to retry')
  })

  test('keeps waking past half an hour while Agent37 says waking, and shows its status', async () => {
    const frame = await frameOf({
      entry: entryOf({ startedAt: new Date(Date.now() - 27 * 60_000).toISOString() }),
      latest: true,
      podStart: signalOf({
        pod: {
          phase: EPodPowerPhase.Starting,
          sandboxReason: undefined,
          agent37Status: ESandboxStatus.Waking,
        },
      }),
    })
    expect(frame).toMatch(/Waking sandbox… 2[67] min/)
    expect(frame).toMatch(/Agent37 reports the pod waking for 2[67] min/)
    expect(frame).toContain('This is taking longer than')
    expect(frame).not.toContain("couldn't start")
  })
})

describe('the working line while the pod fails', () => {
  test('replaces the waking count with the failure the panel shows', async () => {
    const frame = await frameOfNode(
      <WorkingLine
        elapsedMs={10_000}
        outputTokens={0}
        interrupting={false}
        verb={EWorkingVerb.Waking}
        podStart={failedSignal()}
      />,
    )
    expect(frame).toContain("Agent37 couldn't start this pod")
    expect(frame).toContain('Agent37 timed out')
    expect(frame).not.toContain('Waking the pod for')
  })

  test('shows the Agent37 status line under the waking count', async () => {
    const frame = await frameOfNode(
      <WorkingLine
        elapsedMs={10_000}
        outputTokens={0}
        interrupting={false}
        verb={EWorkingVerb.Waking}
        podStart={signalOf({ startLine: 'Agent37 reports the pod waking for 10 s.' })}
      />,
    )
    expect(frame).toContain('Agent37 reports the pod waking for 10 s.')
  })
})
