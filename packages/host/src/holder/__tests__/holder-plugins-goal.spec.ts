import { describe, expect, it } from 'bun:test'

import { composeCommands } from '@dltech/atlas-commands'
import { createRecordEventSchema, type RecordEvent } from '@dltech/atlas-core'
import { ControlPlane } from '@dltech/atlas-control'
import { InMemoryControlStore } from '@dltech/atlas-control/testing'
import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { goalClient } from '@dltech/atlas-plugin-goal/client'
import { goalControl } from '@dltech/atlas-plugin-goal/control'
import { goalCoreSlots } from '@dltech/atlas-plugin-goal/core'
import { goalPod } from '@dltech/atlas-plugin-goal/pod'
import { composePlugins, definePlugin, hostViewsOf } from '@dltech/atlas-plugin-sdk'

import { flushUntil, makeRig, seedSession, THREAD_ID } from './holder-rig'

const goalPlugin = definePlugin({
  name: 'goal',
  ...goalCoreSlots,
  pod: goalPod,
  control: goalControl,
  client: goalClient,
  transport: 'none',
})

const goalRig = async (script: ScriptedModelStep[]) => {
  const composed = composePlugins([goalPlugin])
  const model = new ScriptedModel(script)
  const store = new InMemoryControlStore()
  const plane = new ControlPlane({
    store,
    eventSchema: createRecordEventSchema({ pluginBodies: composed.eventBodies }),
    pluginViews: composed.views,
  })
  const rig = await makeRig({
    store,
    plane,
    script,
    plugins: composed,
    commands: composeCommands(composed.commands),
    podCommands: [composed.pod.commands],
    pluginViews: hostViewsOf({
      hostViews: composed.hostViews,
      resources: composed.pod.resources,
    }),
    model: () => model,
  })
  await seedSession(rig)
  await rig.holder.start()
  return rig
}

type Rig = Awaited<ReturnType<typeof goalRig>>

const eventsOf = async (rig: Rig): Promise<RecordEvent[]> => {
  const events: RecordEvent[] = []
  let afterSeq = 0
  for (;;) {
    const page = await rig.plane.readEvents({
      threadId: THREAD_ID,
      afterSeq,
      limit: 1000,
      visible: false,
    })
    events.push(...page.events)
    if (page.next === undefined) return events
    afterSeq = page.next
  }
}

const countOf = async (rig: Rig, predicate: (event: RecordEvent) => boolean): Promise<number> =>
  (await eventsOf(rig)).filter(predicate).length

const hasEvent = async (rig: Rig, predicate: (event: RecordEvent) => boolean): Promise<boolean> =>
  (await eventsOf(rig)).some(predicate)

const isGoalContinued = (event: RecordEvent): boolean =>
  event.type === 'nudge' && event.label === 'goal continued'

const isCompletedEnding = (event: RecordEvent): boolean =>
  event.type === 'turn-ended' && event.outcome === 'completed'

describe('a session that registers the goal plugin', () => {
  it('continues the goal after a clean turn and stops after goal_complete', async () => {
    const script: ScriptedModelStep[] = [
      { text: 'working on the goal' },
      { calls: [{ callId: 'c1', name: 'goal_complete', input: { summary: 'shipped' } }] },
      { text: 'the goal is met' },
    ]
    const rig = await goalRig(script)

    await rig.post('/goal ship goal mode')
    await rig.wake()

    expect(
      await flushUntil({
        check: () => hasEvent(rig, (event) => event.type === 'goal-completed'),
      }),
    ).toBe(true)

    const events = await eventsOf(rig)
    expect(
      events.find((event) => event.type === 'nudge' && event.label === 'goal set'),
    ).toBeDefined()
    expect(events.filter(isGoalContinued)).toHaveLength(1)
    expect(events.some((event) => event.type === 'tool-result')).toBe(true)
    expect(events.filter(isCompletedEnding).length).toBeGreaterThanOrEqual(2)

    const turnsAtCompletion = await countOf(rig, (event) => event.type === 'turn-started')
    await rig.flush()
    await rig.flush()
    expect(await countOf(rig, isGoalContinued)).toBe(1)
    expect(await countOf(rig, (event) => event.type === 'turn-started')).toBe(turnsAtCompletion)

    await rig.post('/goal')
    await rig.wake()
    expect(
      await flushUntil({
        check: () =>
          hasEvent(
            rig,
            (event) => event.type === 'input-refused' && event.reason === 'No goal is set.',
          ),
      }),
    ).toBe(true)
  })

  it('appends no continuation when the operator stops the turn', async () => {
    const script: ScriptedModelStep[] = [
      { calls: [{ callId: 'call-1', name: 'bash', input: { command: 'sleep 600' } }] },
      { text: 'never reached' },
    ]
    const rig = await goalRig(script)

    await rig.post('/goal ship goal mode')
    await rig.wake()
    expect(
      await flushUntil({ check: () => hasEvent(rig, (event) => event.type === 'tool-dispatched') }),
    ).toBe(true)

    await rig.postStop()
    await rig.wake()
    await rig.flush()
    expect(
      await flushUntil({
        check: () =>
          hasEvent(rig, (event) => event.type === 'turn-ended' && event.outcome === 'stopped'),
        attempts: 200,
        clock: rig.clock,
        advanceMs: 2_000,
      }),
    ).toBe(true)

    await rig.flush()
    expect(await countOf(rig, isGoalContinued)).toBe(0)

    await rig.post('/goal')
    await rig.wake()
    expect(
      await flushUntil({
        check: () =>
          hasEvent(rig, (event) => event.type === 'goal-shown' && event.text === 'ship goal mode'),
      }),
    ).toBe(true)
  })
})
