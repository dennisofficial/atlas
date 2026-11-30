import { describe, expect, it } from 'bun:test'

import {
  cloudSettingsChangedOf,
  cloudSyncNeededBy,
  ECloudSetting,
  resourcesChangedBy,
} from '../cloud-edits'
import type { ToolOutcome } from '../tool'

const DONE: ToolOutcome = { ok: true, output: null, modelText: 'done' }
const FAILED: ToolOutcome = { ok: false, reason: 'refused' }

const mcpEditor = {
  cloudSettingsChangedBy: (input: unknown): readonly ECloudSetting[] =>
    (input as { action: string }).action === 'list' ? [] : [ECloudSetting.McpServers],
}

const RESOURCES = [
  { name: 'mcp-config', cloud: [ECloudSetting.McpServers] },
  { name: 'mcp-tools', cloud: [ECloudSetting.McpServers] },
  { name: 'skills', cloud: [ECloudSetting.Skills] },
  { name: 'memory-index' },
]

describe('cloudSettingsChangedOf', () => {
  it('names the settings a successful call changed', () => {
    expect(
      cloudSettingsChangedOf({ tool: mcpEditor, input: { action: 'add' }, result: DONE }),
    ).toEqual([ECloudSetting.McpServers])
  })

  it('names nothing when the call failed', () => {
    expect(
      cloudSettingsChangedOf({ tool: mcpEditor, input: { action: 'add' }, result: FAILED }),
    ).toEqual([])
  })

  it('names nothing when the input changes nothing', () => {
    expect(
      cloudSettingsChangedOf({ tool: mcpEditor, input: { action: 'list' }, result: DONE }),
    ).toEqual([])
  })

  it('names nothing for a tool that changes no cloud setting', () => {
    expect(cloudSettingsChangedOf({ tool: {}, input: {}, result: DONE })).toEqual([])
    expect(cloudSettingsChangedOf({ tool: undefined, input: {}, result: DONE })).toEqual([])
  })
})

describe('resourcesChangedBy', () => {
  it('picks every resource loaded from a changed setting', () => {
    expect(
      resourcesChangedBy({ changed: [ECloudSetting.McpServers], resources: RESOURCES }).map(
        (resource) => resource.name,
      ),
    ).toEqual(['mcp-config', 'mcp-tools'])
  })

  it('picks nothing when no setting changed', () => {
    expect(resourcesChangedBy({ changed: [], resources: RESOURCES })).toEqual([])
  })

  it('leaves out resources of other settings and resources with no cloud source', () => {
    expect(
      resourcesChangedBy({ changed: [ECloudSetting.Skills], resources: RESOURCES }).map(
        (resource) => resource.name,
      ),
    ).toEqual(['skills'])
  })
})

describe('cloudSyncNeededBy', () => {
  it('is true for a changed file mount or signing key', () => {
    expect(cloudSyncNeededBy([ECloudSetting.Files])).toBe(true)
    expect(cloudSyncNeededBy([ECloudSetting.Skills, ECloudSetting.Signing])).toBe(true)
  })

  it('is false for settings the sandbox does not hold', () => {
    expect(cloudSyncNeededBy([])).toBe(false)
    expect(cloudSyncNeededBy([ECloudSetting.McpServers, ECloudSetting.Skills])).toBe(false)
  })
})
