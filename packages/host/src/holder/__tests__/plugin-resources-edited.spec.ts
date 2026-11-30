import { describe, expect, it } from 'bun:test'

import {
  ECloudSetting,
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  toCallId,
  toThreadId,
  type ToolOutcome,
} from '@dltech/atlas-core'
import { readResource } from '@dltech/atlas-plugin-sdk'
import { z } from 'zod'

import { pluginResourcesEditedHook } from '../plugin-resource-edits'
import { rig, stringResource } from './plugin-resources-rig'

const editSchema = z.strictObject({ write: z.boolean() })

class EditTool extends SchemaTool<typeof editSchema> {
  readonly name = 'edit-config'
  readonly description = 'edit the cloud config'
  readonly effect = EToolEffect.Write
  readonly inputSchema = editSchema
  override readonly pathFields = TAKES_NO_PATHS

  override cloudSettingsChangedBy(input: unknown): readonly ECloudSetting[] {
    const parsed = editSchema.safeParse(input)
    return parsed.success && parsed.data.write ? [ECloudSetting.McpServers] : []
  }

  protected override async run(): Promise<ToolOutcome> {
    return { ok: true, output: null, modelText: 'edited' }
  }
}

const DONE: ToolOutcome = { ok: true, output: null, modelText: 'edited' }

const editedRig = () => {
  const loads: string[] = []
  const cloud = { value: 'before' }
  const config = stringResource({
    name: 'config',
    loads,
    value: () => cloud.value,
    cloud: [ECloudSetting.McpServers],
  })
  const skills = stringResource({
    name: 'skills',
    loads,
    value: () => 'skills',
    cloud: [ECloudSetting.Skills],
  })
  const turn = rig({ resources: [config, skills] })
  const tool = new EditTool()
  const hook = pluginResourcesEditedHook({
    sync: turn.sync,
    find: (name) => (name === tool.name ? tool : undefined),
  })
  const after = (args: { input: unknown; result?: ToolOutcome; signal?: AbortSignal }) =>
    hook.run({
      call: {
        callId: toCallId('c1'),
        name: tool.name,
        input: args.input,
        effect: EToolEffect.Write,
        threadId: toThreadId('t1'),
      },
      result: args.result ?? DONE,
      projectDirectory: '/work',
      signal: args.signal ?? new AbortController().signal,
    })
  return { turn, loads, cloud, config, after }
}

describe('a tool call that changes a cloud setting', () => {
  it('reloads the resources of that setting before the call result returns', async () => {
    const { turn, loads, cloud, config, after } = editedRig()
    await turn.run()
    loads.length = 0
    cloud.value = 'after'

    await after({ input: { write: true } })

    expect(loads).toEqual(['config'])
    expect(readResource({ ctx: turn.ctx, resource: config })).toBe('after')
  })

  it('reloads nothing when the call failed or changed nothing', async () => {
    const { turn, loads, cloud, config, after } = editedRig()
    await turn.run()
    loads.length = 0
    cloud.value = 'after'

    await after({ input: { write: false } })
    await after({ input: { write: true }, result: { ok: false, reason: 'refused' } })

    expect(loads).toEqual([])
    expect(readResource({ ctx: turn.ctx, resource: config })).toBe('before')
  })

  it('loads again after a reload that was already running, so the edit is not lost', async () => {
    const { turn, loads, cloud, config, after } = editedRig()
    await turn.run()
    loads.length = 0
    const running = turn.sync.reloadEdited([ECloudSetting.McpServers])
    cloud.value = 'after'

    await after({ input: { write: true } })
    await running

    expect(loads).toEqual(['config', 'config'])
    expect(readResource({ ctx: turn.ctx, resource: config })).toBe('after')
  })

  it('stops waiting when the call is interrupted', async () => {
    const { turn, after } = editedRig()
    await turn.run()
    const interrupt = new AbortController()
    interrupt.abort()

    expect(await after({ input: { write: true }, signal: interrupt.signal })).toEqual({})
  })
})
