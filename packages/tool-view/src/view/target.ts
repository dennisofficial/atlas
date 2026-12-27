export enum ETargetKind {
  Path = 'path',
  Command = 'command',
  Query = 'query',
  Url = 'url',
  Pattern = 'pattern',
  Match = 'match',
  Plan = 'plan',
  Tool = 'tool',
  Mcp = 'mcp',
  Skill = 'skill',
  Memory = 'memory',
  Agent = 'agent',
  Session = 'session',
  SubAgents = 'sub-agents',
  Browser = 'browser',
  Push = 'push',
  Commit = 'commit',
  Staged = 'staged',
  Tests = 'tests',
  Typecheck = 'typecheck',
  Shell = 'shell',
  Kill = 'kill',
  Advisor = 'advisor',
  Text = 'text',
}

export enum EPathAction {
  Read = 'read',
  Generate = 'generate',
  Write = 'write',
  Create = 'create',
  Edit = 'edit',
  Editing = 'editing',
  Writing = 'writing',
}

export enum EMemoryAction {
  Recall = 'recall',
  Remember = 'remember',
  Revise = 'revise',
  Forget = 'forget',
}

export enum EAgentAction {
  Spawn = 'spawn',
  Say = 'say',
  Resume = 'resume',
  Stop = 'stop',
}

export enum ESessionAction {
  Archive = 'archive',
  Message = 'message',
  Rename = 'rename',
  Spawn = 'spawn',
  Teammate = 'teammate',
}

export enum ESessionRecipient {
  Parent = 'parent',
  Unnamed = 'unnamed',
}

export enum EAdvisorAction {
  Asked = 'asked',
  Asking = 'asking',
}

type ValueTarget =
  | ETargetKind.Command
  | ETargetKind.Query
  | ETargetKind.Url
  | ETargetKind.Pattern
  | ETargetKind.Match
  | ETargetKind.Tool
  | ETargetKind.Text
  | ETargetKind.Shell

export type ToolTarget =
  | { kind: ValueTarget; value: string }
  | { kind: ETargetKind.Path; value: string; action: EPathAction }
  | { kind: ETargetKind.Plan }
  | { kind: ETargetKind.Staged }
  | { kind: ETargetKind.Mcp; server: string; value: string }
  | { kind: ETargetKind.Skill; value?: string | undefined }
  | { kind: ETargetKind.Memory; action: EMemoryAction; value?: string | undefined }
  | { kind: ETargetKind.Agent; action: EAgentAction; value?: string | undefined }
  | {
      kind: ETargetKind.Session
      action: ESessionAction
      value?: string | undefined
      recipient?: ESessionRecipient | undefined
    }
  | { kind: ETargetKind.SubAgents }
  | { kind: ETargetKind.Browser; value?: string | undefined }
  | { kind: ETargetKind.Tests; passed: number; failed: number | null }
  | { kind: ETargetKind.Typecheck; errors: number; ok: boolean }
  | { kind: ETargetKind.Kill; value?: string | undefined }
  | { kind: ETargetKind.Push; value?: string | undefined }
  | { kind: ETargetKind.Commit; value?: string | undefined }
  | { kind: ETargetKind.Advisor; action: EAdvisorAction }

export enum EMeasureKind {
  Count = 'count',
  Diff = 'diff',
  Exit = 'exit',
  Status = 'status',
  Label = 'label',
  None = 'none',
}

export enum ECountUnit {
  Line = 'line',
  Match = 'match',
  Path = 'path',
  Task = 'task',
  Result = 'result',
  Byte = 'byte',
  SubAgent = 'sub-agent',
  Blocked = 'blocked',
  Running = 'running',
  Ended = 'ended',
}

export enum EStatus {
  Done = 'done',
  Failed = 'failed',
  Green = 'green',
  New = 'new',
  Edited = 'edited',
  Killed = 'killed',
  Pushed = 'pushed',
  Committed = 'committed',
  Staged = 'staged',
  Denied = 'denied',
  Awaiting = 'awaiting',
  Saved = 'saved',
  Forgotten = 'forgotten',
  Queued = 'queued',
  Running = 'running',
  Stopping = 'stopping',
  AlreadyDone = 'already-done',
  AlreadyFailed = 'already-failed',
  AlreadyStopped = 'already-stopped',
  Blocked = 'blocked',
  Paused = 'paused',
  WaitingForModel = 'waiting-for-model',
  AlreadyArchived = 'already-archived',
  Background = 'background',
  Empty = 'empty',
  Quiet = 'quiet',
  Read = 'read',
  Cut = 'cut',
  Stopped = 'stopped',
}

export type ToolMeasure =
  | { kind: EMeasureKind.Count; unit: ECountUnit; value: number }
  | { kind: EMeasureKind.Diff; added: number; removed: number }
  | { kind: EMeasureKind.Exit; value: number }
  | { kind: EMeasureKind.Status; value: EStatus }
  | { kind: EMeasureKind.Label; value: string }
  | { kind: EMeasureKind.None }

export const NO_MEASURE: ToolMeasure = { kind: EMeasureKind.None }

export const countOf = (unit: ECountUnit, value: number): ToolMeasure => ({
  kind: EMeasureKind.Count,
  unit,
  value,
})

export const statusOf = (value: EStatus): ToolMeasure => ({ kind: EMeasureKind.Status, value })

export const labelOf = (value: string): ToolMeasure => ({ kind: EMeasureKind.Label, value })

export const pathTarget = (value: string, action: EPathAction = EPathAction.Read): ToolTarget => ({
  kind: ETargetKind.Path,
  value,
  action,
})

export const textTarget = (value: string): ToolTarget => ({ kind: ETargetKind.Text, value })
