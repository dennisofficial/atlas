import type { JsonValue } from '@dltech/atlas-core'
import {
  dataEditorReducer,
  dataSizeLabel,
  EDataEditorAction,
  formatDataValue,
  initialDataEditorState,
  sortedDataEntries,
  type DataEditorState,
} from '@dltech/atlas-client/artifacts'

import type { ListPanelRow } from '../ui/components/list-panel'
import type { Hint } from '../ui/hint-layout'
import type { ArtifactDataRow, ArtifactRow } from './session-artifacts-api'

export enum EArtifactsStage {
  List = 'list',
  Keys = 'keys',
}

export enum EArtifactsEditorMode {
  Edit = 'edit',
  New = 'new',
}

export type ArtifactsEditor = { mode: EArtifactsEditorMode; state: DataEditorState }

type RowMark = { text: string; tone: 'ok' | 'warn' | 'meta' }

const STATUS_MARKS: Readonly<Record<ArtifactRow['status'], RowMark>> = {
  ready: { text: '●', tone: 'ok' },
  building: { text: '…', tone: 'warn' },
  failed: { text: '○', tone: 'warn' },
}

export const artifactRowsOf = (artifacts: readonly ArtifactRow[]): readonly ListPanelRow[] =>
  artifacts.map((artifact) => ({
    key: artifact.subdomain,
    label: artifact.name,
    detail: artifact.status,
    mark: STATUS_MARKS[artifact.status],
  }))

export const dataRowsOf = (entries: readonly ArtifactDataRow[]): readonly ListPanelRow[] =>
  sortedDataEntries(entries).map((entry) => ({
    key: entry.key,
    label: entry.key,
    detail: dataSizeLabel(entry.size),
  }))

export const editorStateOf = (args: {
  key: string
  value: JsonValue | undefined
}): DataEditorState =>
  dataEditorReducer(initialDataEditorState, {
    type: EDataEditorAction.Loaded,
    key: args.key,
    saved: args.value === undefined ? '' : formatDataValue(args.value),
  })

export const artifactPanelTitleOf = (args: {
  stage: EArtifactsStage
  artifact: ArtifactRow | null
}): string =>
  args.stage === EArtifactsStage.List || args.artifact === null
    ? 'artifacts'
    : `artifacts: ${args.artifact.name}`

export const artifactPanelEmptyOf = (stage: EArtifactsStage): string =>
  stage === EArtifactsStage.List ? 'you have no artifacts yet' : 'this artifact has no data keys'

export const deletePromptOf = (key: string): string => `delete "${key}" and its value?`

export const ARTIFACT_LIST_HINTS: readonly Hint[] = [
  { key: '↑↓', label: 'pick' },
  { key: '⏎', label: 'keys' },
  { key: 'o', label: 'open in the browser' },
  { key: 'esc', label: 'close' },
]

export const ARTIFACT_KEY_HINTS: readonly Hint[] = [
  { key: '↑↓', label: 'pick' },
  { key: '⏎', label: 'edit the value' },
  { key: 'n', label: 'new key' },
  { key: 'd', label: 'delete' },
  { key: 'o', label: 'open in the browser' },
  { key: 'esc', label: 'back' },
]

export const ARTIFACT_EDITOR_HINTS: readonly Hint[] = [
  { key: '⏎', label: 'save' },
  { key: 'esc', label: 'cancel' },
]

export const ARTIFACT_KEY_NAME_HINTS: readonly Hint[] = [
  { key: '⏎', label: 'type the value' },
  { key: 'esc', label: 'cancel' },
]

export const ARTIFACT_DELETE_HINTS: readonly Hint[] = [
  { key: 'y', label: 'delete it' },
  { key: 'esc', label: 'keep it' },
]
