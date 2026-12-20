import type { RecordEvent, WebSearchFindings } from '@dltech/atlas-core'
import type { EditOutput } from '@dltech/atlas-tools/edit'
import { editInputSchema } from '@dltech/atlas-tools/edit'
import type { GlobOutput } from '@dltech/atlas-tools/glob'
import { globInputSchema } from '@dltech/atlas-tools/glob'
import type { GrepOutput } from '@dltech/atlas-tools/grep'
import { grepInputSchema } from '@dltech/atlas-tools/grep'
import type { MultiEditOutput } from '@dltech/atlas-tools/multi-edit'
import { multiEditInputSchema } from '@dltech/atlas-tools/multi-edit'
import type { ReadToolOutput } from '@dltech/atlas-tools/read'
import { readInputSchema } from '@dltech/atlas-tools/read'
import type { SdkWriteOutput } from '../prebuilt/write-diff'
import { writeInputSchema } from '@dltech/atlas-tools/write'
import type { BashForegroundOutput } from '@dltech/atlas-tools/bash-tool-output'
import type { WebFetchOutput } from '@dltech/atlas-plugin-web/pod'
import { webFetchInputSchema, webSearchInputSchema } from '@dltech/atlas-plugin-web/pod'
import type { z } from 'zod'

import { bashInputSchema } from '../prebuilt/bash'
import { spawnSchema, type AgentSpawnOutput } from '../sub-agents/spawn-tool'

export type ToolName =
  | 'bash'
  | 'read'
  | 'write'
  | 'edit'
  | 'multi_edit'
  | 'grep'
  | 'glob'
  | 'web_search'
  | 'web_fetch'
  | 'agent_spawn'
  | 'final_answer'

export type BashInput = z.output<typeof bashInputSchema>
export type ReadInput = z.output<typeof readInputSchema>
export type WriteInput = z.output<typeof writeInputSchema>
export type EditInput = z.output<typeof editInputSchema>
export type MultiEditInput = z.output<typeof multiEditInputSchema>
export type GrepInput = z.output<typeof grepInputSchema>
export type GlobInput = z.output<typeof globInputSchema>
export type WebSearchInput = z.output<typeof webSearchInputSchema>
export type WebFetchInput = z.output<typeof webFetchInputSchema>
export type AgentSpawnInput = z.output<typeof spawnSchema>
export type FinalAnswerInput = unknown

export type ModelTextOutput<T> = T & { modelText?: string | undefined }

export type ToolTypes = {
  bash: { input: BashInput; output: ModelTextOutput<BashForegroundOutput> }
  read: { input: ReadInput; output: ModelTextOutput<ReadToolOutput> }
  write: { input: WriteInput; output: ModelTextOutput<SdkWriteOutput> }
  edit: { input: EditInput; output: ModelTextOutput<EditOutput> }
  multi_edit: { input: MultiEditInput; output: ModelTextOutput<MultiEditOutput> }
  grep: { input: GrepInput; output: ModelTextOutput<GrepOutput> }
  glob: { input: GlobInput; output: ModelTextOutput<GlobOutput> }
  web_search: { input: WebSearchInput; output: WebSearchFindings }
  web_fetch: { input: WebFetchInput; output: WebFetchOutput }
  agent_spawn: { input: AgentSpawnInput; output: AgentSpawnOutput }
  final_answer: { input: FinalAnswerInput; output: unknown }
}

export type ToolInputOf<K extends ToolName> = ToolTypes[K]['input']
export type ToolOutputOf<K extends ToolName> = ToolTypes[K]['output']

type ToolPartBase = {
  toolCallId: string
  title?: string | undefined
  providerExecuted?: boolean | undefined
}

type ToolPartStates<K extends ToolName> =
  | { state: 'input-streaming'; input?: Partial<ToolInputOf<K>> | undefined }
  | { state: 'input-available'; input: ToolInputOf<K> }
  | { state: 'approval-requested'; input: ToolInputOf<K>; approval: ToolApprovalPart }
  | { state: 'approval-responded'; input: ToolInputOf<K>; approval: ToolApprovalPart }
  | { state: 'output-available'; input: ToolInputOf<K>; output: ToolOutputOf<K> }
  | { state: 'output-error'; input?: ToolInputOf<K> | undefined; errorText: string }
  | { state: 'output-denied'; input: ToolInputOf<K>; approval: ToolApprovalPart }

export type ToolApprovalPart = {
  id: string
  approved?: boolean | undefined
  requestReason?: string | undefined
  reason?: string | undefined
}

export type ToolPartState = ToolPartStates<ToolName>['state']

export type ToolPartOf<K extends ToolName> = ToolPartBase &
  ({ type: `tool-${K}` } | { type: 'dynamic-tool'; toolName: K }) &
  ToolPartStates<K>

export type ToolPartOfState<K extends ToolName, S extends ToolPartState> = ToolPartBase &
  ({ type: `tool-${K}` } | { type: 'dynamic-tool'; toolName: K }) &
  Extract<ToolPartStates<K>, { state: S }>

type StoredToolCalled = Extract<RecordEvent, { type: 'tool-called' }>
type StoredToolResult = Extract<RecordEvent, { type: 'tool-result' }>

export type ToolCalledOf<K extends ToolName> = StoredToolCalled & {
  name: K
  input: ToolInputOf<K>
}

export type ToolResultOf<K extends ToolName> = StoredToolResult & {
  name: K
  output: ToolOutputOf<K>
  error?: undefined
}

export type ToolFailureOf<K extends ToolName> = StoredToolResult & {
  name: K
  error: { message: string }
  output?: undefined
}

export type ToolEventOf<K extends ToolName> = ToolCalledOf<K> | ToolResultOf<K>

export type AnyToolEventOf<K extends ToolName> = ToolEventOf<K> | ToolFailureOf<K>

export type WrappedToolEventOf<K extends ToolName> = {
  type: 'event'
  event: AnyToolEventOf<K>
}
