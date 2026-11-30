import { describe, expect, it } from 'bun:test'

import { ECloudSetting } from '@dltech/atlas-core'

import { CloudConfigTool } from '../cloud-config'
import { fakeCloudConfig, fakePersonalConfig } from './support-cloud-config'

const tool = new CloudConfigTool({
  personal: fakePersonalConfig().client,
  project: fakeCloudConfig().client,
})

const FILES = [ECloudSetting.Files]

describe('the Cloud settings cloud_config changes', () => {
  it('names the file mounts for a set, a move and a remove, at every scope', () => {
    for (const scope of ['personal', 'project', 'group']) {
      for (const action of ['set', 'remove']) {
        expect(
          tool.cloudSettingsChangedBy({ scope, kind: 'file', action, path: '.env', contents: 'x' }),
        ).toEqual(FILES)
      }
    }
    expect(
      tool.cloudSettingsChangedBy({ kind: 'file', action: 'set', path: '.env', grant: 'g' }),
    ).toEqual(FILES)
  })

  it('names the file mounts when a grant is removed with its files', () => {
    expect(tool.cloudSettingsChangedBy({ kind: 'grant', action: 'remove', name: 'g' })).toEqual(
      FILES,
    )
  })

  it('names nothing for a read or a list', () => {
    expect(tool.cloudSettingsChangedBy({ kind: 'file', action: 'list' })).toEqual([])
    expect(tool.cloudSettingsChangedBy({ kind: 'file', action: 'read', path: '.env' })).toEqual([])
    expect(tool.cloudSettingsChangedBy({ kind: 'grant', action: 'list' })).toEqual([])
  })

  it('names nothing for a secret, because every shell reads the secrets when it starts', () => {
    for (const action of ['set', 'remove']) {
      expect(
        tool.cloudSettingsChangedBy({ kind: 'secret', action, name: 'TOKEN', value: 'v' }),
      ).toEqual([])
    }
  })

  it('names nothing for a setting or for a grant that is set or renamed', () => {
    expect(
      tool.cloudSettingsChangedBy({ kind: 'setting', action: 'set', name: 'k', value: 'v' }),
    ).toEqual([])
    expect(tool.cloudSettingsChangedBy({ kind: 'grant', action: 'set', name: 'g' })).toEqual([])
  })

  it('names nothing for input it cannot read', () => {
    expect(tool.cloudSettingsChangedBy({ kind: 'file', action: 'bogus' })).toEqual([])
    expect(tool.cloudSettingsChangedBy('file')).toEqual([])
  })

  it('tells the model when each kind of change applies', () => {
    expect(tool.description).toContain('before the call returns')
    expect(tool.description).not.toContain('before the next turn')
  })
})
