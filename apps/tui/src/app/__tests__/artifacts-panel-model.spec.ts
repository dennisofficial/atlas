import { describe, expect, it } from 'bun:test'

import { isDirty } from '@dltech/atlas-client/artifacts'

import {
  artifactPanelEmptyOf,
  artifactPanelTitleOf,
  artifactRowsOf,
  dataRowsOf,
  deletePromptOf,
  EArtifactsStage,
  editorStateOf,
} from '../artifacts-panel-model'
import type { ArtifactRow } from '../session-artifacts-api'

const artifact = (args: { name: string; status: ArtifactRow['status'] }): ArtifactRow => ({
  subdomain: args.name.toLowerCase(),
  name: args.name,
  url: `https://${args.name.toLowerCase()}.byatlas.site`,
  status: args.status,
  updatedAt: '2026-12-03T00:00:00.000Z',
})

describe('the artifact rows', () => {
  it('labels an artifact with its name and marks how it is doing', () => {
    const rows = artifactRowsOf([
      artifact({ name: 'Budget', status: 'ready' }),
      artifact({ name: 'Sketch', status: 'building' }),
      artifact({ name: 'Broken', status: 'failed' }),
    ])

    expect(rows.map((row) => row.label)).toEqual(['Budget', 'Sketch', 'Broken'])
    expect(rows.map((row) => row.mark?.tone)).toEqual(['ok', 'warn', 'warn'])
    expect(rows.map((row) => row.key)).toEqual(['budget', 'sketch', 'broken'])
  })
})

describe('the data key rows', () => {
  it('sorts the keys and shows each value size', () => {
    const rows = dataRowsOf([
      { key: 'zeta', size: 2048, updatedAt: '2026-12-03T00:00:00.000Z' },
      { key: 'alpha', size: 12, updatedAt: '2026-12-03T00:00:00.000Z' },
    ])

    expect(rows.map((row) => row.label)).toEqual(['alpha', 'zeta'])
    expect(rows.map((row) => row.detail)).toEqual(['12 B', '2.0 KB'])
  })
})

describe('the value an editor opens with', () => {
  it('pretty prints the stored value and starts clean', () => {
    const state = editorStateOf({ key: 'settings', value: { theme: 'dark' } })

    expect(state.key).toBe('settings')
    expect(state.draft).toBe('{\n  "theme": "dark"\n}')
    expect(isDirty(state)).toBe(false)
  })

  it('starts a new key with nothing to save', () => {
    const state = editorStateOf({ key: 'greeting', value: undefined })

    expect(state.draft).toBe('')
    expect(isDirty(state)).toBe(false)
  })
})

describe('the panel copy', () => {
  it('names the artifact once a key is picked', () => {
    const row = artifact({ name: 'Budget', status: 'ready' })

    expect(artifactPanelTitleOf({ stage: EArtifactsStage.List, artifact: null })).toBe('artifacts')
    expect(artifactPanelTitleOf({ stage: EArtifactsStage.Keys, artifact: row })).toBe(
      'artifacts: Budget',
    )
  })

  it('says what an empty stage means', () => {
    expect(artifactPanelEmptyOf(EArtifactsStage.List)).toBe('you have no artifacts yet')
    expect(artifactPanelEmptyOf(EArtifactsStage.Keys)).toBe('this artifact has no data keys')
  })

  it('asks before a key is deleted', () => {
    expect(deletePromptOf('settings')).toBe('delete "settings" and its value?')
  })
})
