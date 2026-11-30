import { describe, expect, it } from 'bun:test'

import { ECloudSetting, EToolEffect, toCallId, toThreadId } from '@dltech/atlas-core'

import { pluginResourcesNotifiedHook } from '../plugin-resources'
import { rig, stringResource } from './plugin-resources-rig'

const notifiedRig = (args: { podReady?: boolean } = {}) => {
  const loads: string[] = []
  const config = stringResource({
    name: 'config',
    loads,
    value: () => 'value',
    cloud: [ECloudSetting.McpServers],
  })
  const skills = stringResource({
    name: 'skills',
    loads,
    value: () => 'skills',
    cloud: [ECloudSetting.Skills],
  })
  const turn = rig({ resources: [config, skills], podReady: args.podReady })
  const hook = pluginResourcesNotifiedHook({ sync: turn.sync })
  const after = (signal: AbortSignal = new AbortController().signal) =>
    hook.run({
      call: {
        callId: toCallId('c1'),
        name: 'any',
        input: {},
        effect: EToolEffect.Write,
        threadId: toThreadId('t1'),
      },
      result: { ok: true, output: null, modelText: 'done' },
      projectDirectory: '/work',
      signal,
    })
  return { turn, loads, after }
}

describe('a cloud change announced to a held session', () => {
  it('reloads the resources of that setting and holds the next tool result until it lands', async () => {
    const { turn, loads, after } = notifiedRig()
    await turn.run()
    loads.length = 0

    turn.sync.notifyEdited([ECloudSetting.McpServers])
    await after()

    expect(loads).toEqual(['config'])
  })

  it('does nothing before the sync has started', async () => {
    const { turn, loads, after } = notifiedRig()

    turn.sync.notifyEdited([ECloudSetting.McpServers])
    await after()

    expect(loads).toEqual([])
    expect(turn.events).toEqual([])
  })

  it('leaves the resource to the next turn start while the sandbox is not answering', async () => {
    const { turn, loads, after } = notifiedRig({ podReady: false })
    turn.start()
    await turn.settled()
    loads.length = 0

    turn.sync.notifyEdited([ECloudSetting.McpServers])
    await after()

    expect(loads).toEqual([])
  })

  it('stops waiting when the turn is aborted', async () => {
    const { turn, after } = notifiedRig()
    await turn.run()
    turn.sync.notifyEdited([ECloudSetting.McpServers])
    const abort = new AbortController()
    abort.abort()

    await after(abort.signal)

    await turn.settled()
  })
})
