import { describe, expect, it } from 'bun:test'

import { composeCommands } from '@dltech/atlas-commands'
import { createRecordEventSchema, type RecordEvent } from '@dltech/atlas-core'
import { nativeCommandHandlers, nativeCommands } from '@dltech/atlas-native-commands'
import { ControlPlane } from '@dltech/atlas-control'
import { InMemoryControlStore } from '@dltech/atlas-control/testing'
import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { definePlugin, composePlugins, hostViewsOf } from '@dltech/atlas-plugin-sdk'
import { shellsClient } from '@dltech/atlas-plugin-shells/client'
import { shellsControl } from '@dltech/atlas-plugin-shells/control'
import { shellsCoreSlots } from '@dltech/atlas-plugin-shells/core'
import { shellsPod } from '@dltech/atlas-plugin-shells/pod'

import { flushUntil, makeRig, seedSession, SESSION, THREAD_ID } from './holder-rig'

const shellsPlugin = definePlugin({
  name: 'shells',
  ...shellsCoreSlots,
  pod: shellsPod,
  control: shellsControl,
  client: shellsClient,
  transport: 'stream',
})

const shellsRig = async (script: ScriptedModelStep[]) => {
  const composed = composePlugins([shellsPlugin])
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
    pluginViews: hostViewsOf({ hostViews: composed.hostViews, resources: composed.pod.resources }),
    commands: composeCommands([...nativeCommands, ...composed.commands]),
    commandHandlers: nativeCommandHandlers,
    podCommands: [composed.pod.commands],
    model: () => model,
  })
  await seedSession(rig)
  await rig.holder.start()
  return rig
}

type Rig = Awaited<ReturnType<typeof shellsRig>>

const eventsOf = async (rig: Rig): Promise<RecordEvent[]> =>
  (await rig.plane.readEvents({ threadId: THREAD_ID, afterSeq: 0, limit: 500, visible: false }))
    .events

const has = (type: string) => async (rig: Rig) =>
  (await eventsOf(rig)).some((event) => event.type === type)

describe('a session that registers the shells plugin', () => {
  it('starts a shell, reads it, kills it, and records the ending in the view', async () => {
    const script: ScriptedModelStep[] = [
      {
        calls: [
          {
            callId: 'c1',
            name: 'bash',
            input: {
              command: 'echo tick; sleep 30',
              description: 'ticker',
              background: true,
            },
          },
        ],
      },
      { text: 'started' },
    ]
    const rig = await shellsRig(script)
    await rig.post('start a shell')
    await rig.wake()
    await flushUntil({ check: async () => has('background-shell-started')(rig) })

    const started = (await eventsOf(rig)).find((event) => event.type === 'background-shell-started')
    expect(started).toMatchObject({ command: 'echo tick; sleep 30', description: 'ticker' })
    const shellId = started && 'shellId' in started ? started.shellId : ''
    expect(shellId).toMatch(/^shell-[0-9a-f]{8}$/)
    expect(started && 'cwd' in started ? started.cwd : undefined).toBeString()

    script.push(
      { calls: [{ callId: 'c2', name: 'shell_output', input: { shellId } }] },
      { calls: [{ callId: 'c3', name: 'shell_kill', input: { shellId } }] },
      { text: 'stopped' },
    )
    await flushUntil({
      check: async () =>
        (await eventsOf(rig)).filter((event) => event.type === 'tool-result').length >= 1,
    })
    await rig.post('read it and stop it')
    await rig.wake()
    await flushUntil({ check: async () => has('background-shell-ended')(rig) })

    const events = await eventsOf(rig)
    const results = events.filter((event) => event.type === 'tool-result')
    expect(JSON.stringify(results)).toContain('tick')
    expect(events.filter((event) => event.type === 'background-shell-ended')).toMatchObject([
      { shellId, status: 'killed' },
    ])

    const view = await rig.plane.readSessionView({ sessionId: SESSION, threadId: THREAD_ID })
    expect(view.value.pluginViews.shells).toMatchObject([
      { shellId, status: 'killed', awaitingInput: false, name: 'ticker' },
    ])
  })

  it('records the ending of a shell whose start was summarised away', async () => {
    const script: ScriptedModelStep[] = [
      {
        calls: [
          {
            callId: 'c1',
            name: 'bash',
            input: { command: 'sleep 30', description: 'panel', background: true },
          },
        ],
      },
      { text: 'started' },
      { text: 'still going' },
      { text: 'the notes' },
    ]
    const rig = await shellsRig(script)
    const repliesOf = async () =>
      (await eventsOf(rig)).filter(
        (event) => event.type === 'turn-ended' && event.outcome === 'completed',
      ).length
    await rig.post('start a shell')
    await rig.wake()
    expect(await flushUntil({ check: async () => (await repliesOf()) === 1 })).toBe(true)
    await rig.post('how is it going')
    await rig.wake()
    expect(await flushUntil({ check: async () => (await repliesOf()) === 2 })).toBe(true)

    const before = await eventsOf(rig)
    const started = before.find((event) => event.type === 'background-shell-started')
    const shellId = started?.type === 'background-shell-started' ? started.shellId : ''
    const secondPrompt = before.filter((event) => event.type === 'user-said')[1]
    await rig.plane.post({
      sessionId: SESSION,
      kind: 'command:summarise',
      payload: JSON.stringify({ throughSeq: (secondPrompt?.seq ?? 0) - 1 }),
    })
    await rig.wake()
    expect(await flushUntil({ check: async () => has('history-summarised')(rig) })).toBe(true)

    script.push(
      { calls: [{ callId: 'c2', name: 'shell_kill', input: { shellId } }] },
      { text: 'stopped' },
    )
    await rig.post('stop it')
    await rig.wake()
    await flushUntil({ check: async () => has('background-shell-ended')(rig) })

    expect(
      (await eventsOf(rig)).filter((event) => event.type === 'background-shell-ended'),
    ).toMatchObject([{ shellId, description: 'panel', status: 'killed' }])
  })
})
