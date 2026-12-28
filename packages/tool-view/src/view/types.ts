import type { DiffFile } from '@dltech/atlas-core'

import type { ECallState } from '../tool-runs'
import type { ECallKind } from '../tools/call-kind'
import type { ReadImage } from '../tools/images'
import type { EDetail, EGather, EToolClass } from '../tools/kinds'
import type { ToolMeasure, ToolTarget } from './target'
import type { ToolPicture } from '../tool-picture'

export enum ETone {
  Running = 'running',
  Ok = 'ok',
  Error = 'error',
  Denied = 'denied',
  Muted = 'muted',
}

export type ToolMcp = { server: string; key: string; tool: string }

export type ToolApproval = {
  approvalId: string
  callId: string
  reason?: string | undefined
  input: unknown
}

export type ToolDetail = {
  kind: EDetail
  lines: readonly string[]
  path?: string | undefined
  diff?: DiffFile | undefined
  added?: number | undefined
  removed?: number | undefined
  command?: string | undefined
  exitCode?: number | null | undefined
  backgrounded?: boolean | undefined
  shellId?: string | undefined
  reason?: string | undefined
  image?: ReadImage | undefined
  picture?: ToolPicture | undefined
}

export type ToolView = {
  callId: string | undefined
  threadId: string | undefined
  name: string
  kind: ECallKind
  class: EToolClass
  gather: EGather | null
  state: ECallState
  tone: ETone
  target: ToolTarget
  label?: string | undefined
  path: string | undefined
  measure: ToolMeasure
  failed: boolean
  metric: number | null
  detail: ToolDetail
  mcp: ToolMcp | undefined
  approval: ToolApproval | undefined
  elapsedMs: number | null
  live: boolean
  /** Open on the server as an MCP task, so the row says so in its elapsed slot. */
  serverTask?: true | undefined
  /** Open, but held back by an earlier call that is still open. */
  waiting?: boolean | undefined
}

export type ToolSegment =
  | { kind: 'sentence'; key: string; views: readonly ToolView[] }
  | { kind: 'alone'; key: string; view: ToolView; repeats: number }
  | { kind: 'merged'; key: string; views: readonly ToolView[] }

export type ToolActionCount = {
  action: string
  calls: number
  files: readonly string[]
}

export type ToolSummary = {
  actions: readonly ToolActionCount[]
  calls: number
  executed: number
  distinctFiles: number
  failures: number
  live: boolean
}
