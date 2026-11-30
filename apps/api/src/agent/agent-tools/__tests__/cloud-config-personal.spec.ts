import { describe, expect, it } from 'bun:test'

import { toThreadId, type ToolOutcome } from '@dltech/atlas-core'

import { CloudConfigTool } from '../cloud-config'
import { type FakePersonalConfig, fakePersonalConfig } from './support-cloud-config'

const invoke = (tool: CloudConfigTool, input: unknown): Promise<ToolOutcome> =>
  tool.invoke({
    input,
    signal: new AbortController().signal,
    idempotencyKey: 'key-1',
    projectDirectory: '/work/repo',
    activeWorktree: undefined,
    threadId: toThreadId('thr_1'),
  })

const personalTool = (personal: FakePersonalConfig = fakePersonalConfig()): CloudConfigTool =>
  new CloudConfigTool({ personal: personal.client })

const textOf = (outcome: ToolOutcome): string => (outcome.ok ? outcome.modelText : outcome.reason)

describe('CloudConfigTool personal scope', () => {
  it('works on personal scope for settings, secrets and files', async () => {
    const personal = fakePersonalConfig()
    const tool = personalTool(personal)
    await invoke(tool, { kind: 'grant', action: 'set', name: 'PlanetScale', scope: 'personal' })

    const setting = await invoke(tool, {
      kind: 'setting',
      action: 'set',
      name: 'model.fast',
      value: 'true',
      scope: 'personal',
    })
    expect(textOf(setting)).toBe('Set setting model.fast.')
    expect(textOf(await invoke(tool, { kind: 'setting', action: 'list', scope: 'personal' }))).toBe(
      'settings:\nmodel.fast = true',
    )

    await invoke(tool, {
      kind: 'secret',
      action: 'set',
      name: 'TOKEN',
      value: 'x',
      grant: 'PlanetScale',
      scope: 'personal',
    })
    expect(textOf(await invoke(tool, { kind: 'secret', action: 'list', scope: 'personal' }))).toBe(
      'secret names:\nTOKEN (PlanetScale)',
    )

    const refused = await invoke(tool, {
      kind: 'file',
      action: 'set',
      path: 'apps/api/.env.keys',
      contents: 'x',
      grant: 'PlanetScale',
      scope: 'personal',
    })
    expect(textOf(refused)).toBe('Start the path with ~/ or @/')

    const written = await invoke(tool, {
      kind: 'file',
      action: 'set',
      path: '~/.config/atlas.env',
      contents: 'x',
      grant: 'PlanetScale',
      scope: 'personal',
    })
    expect(textOf(written)).toBe(
      'Set file mount ~/.config/atlas.env. It is written to the sandbox now, or at the start of the next turn if the sandbox is not ready.',
    )
    expect(personal.state.mounts.get('~/.config/atlas.env')?.mode).toBe(0o600)
  })

  it('offers personal scope and refuses project scope when the session has no project', async () => {
    const tool = personalTool()

    const project = await invoke(tool, { kind: 'setting', action: 'list' })
    expect(project).toEqual({
      ok: false,
      reason: 'this session has no project; use scope personal',
    })

    const personal = await invoke(tool, { kind: 'setting', action: 'list', scope: 'personal' })
    expect(textOf(personal)).toBe('No settings.')
  })

  it('moves a personal secret and file to another grant without a value', async () => {
    const personal = fakePersonalConfig()
    const tool = personalTool(personal)
    await invoke(tool, { kind: 'grant', action: 'set', name: 'Scratch', scope: 'personal' })
    await invoke(tool, { kind: 'grant', action: 'set', name: 'PlanetScale', scope: 'personal' })
    await invoke(tool, {
      kind: 'secret',
      action: 'set',
      name: 'TOKEN',
      value: 'x',
      grant: 'Scratch',
      scope: 'personal',
    })
    await invoke(tool, {
      kind: 'file',
      action: 'set',
      path: '~/.config/atlas.env',
      contents: 'x',
      grant: 'Scratch',
      scope: 'personal',
    })

    const movedSecret = await invoke(tool, {
      kind: 'secret',
      action: 'set',
      name: 'TOKEN',
      grant: 'PlanetScale',
      scope: 'personal',
    })
    expect(textOf(movedSecret)).toBe('Moved secret TOKEN to grant PlanetScale.')
    expect(personal.state.secrets.get('TOKEN')).toEqual({ value: 'x', grant: 'PlanetScale' })

    const movedFile = await invoke(tool, {
      kind: 'file',
      action: 'set',
      path: '~/.config/atlas.env',
      grant: 'PlanetScale',
      scope: 'personal',
    })
    expect(textOf(movedFile)).toBe('Moved file mount ~/.config/atlas.env to grant PlanetScale.')
    expect(personal.state.mounts.get('~/.config/atlas.env')?.grant).toBe('PlanetScale')
  })
})
