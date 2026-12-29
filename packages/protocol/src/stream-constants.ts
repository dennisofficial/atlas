export const STREAM_PROTOCOL_VERSION = 7

export const STREAM_PROTOCOL_MIN_VERSION = 1

export const STREAM_SESSION_VIEW_VERSION = 2

export const STREAM_PROMPTS_VERSION = 4

export const STREAM_MCP_TASKS_VERSION = 5

export const STREAM_MCP_TASK_LINK_VERSION = 6

export const STREAM_MCP_TASK_LINKS_VERSION = 7

export const STREAM_EVENT_TYPES_VERSION = 3

export const STREAM_MAX_CLIENT_FRAME_BYTES = 65_536

export const STREAM_HELLO_TIMEOUT_MS = 5_000

export const STREAM_HEARTBEAT_MS = 15_000

export const STREAM_STALL_MS = 40_000

export const STREAM_MAX_SESSION_SUBSCRIPTIONS = 32

export const STREAM_TAIL_EVENTS = 1_000

export const STREAM_TOO_FAR_BEHIND_EVENTS = 1_500

export const STREAM_PAGE_EVENTS = 200

export enum EStreamClose {
  Unauthenticated = 4401,
  SlowConsumer = 4408,
  GoingAway = 1001,
}

export enum EStreamResetReason {
  Fork = 'fork',
  Ahead = 'ahead',
  TooFarBehind = 'too-far-behind',
}

export enum EStreamClearReason {
  HolderLost = 'holder-lost',
  Lost = 'lost',
}

export enum EStreamErrorCode {
  NotFound = 'not-found',
  ForbiddenLimit = 'forbidden-limit',
  BadFrame = 'bad-frame',
  Internal = 'internal',
}

export enum EStreamBlockKind {
  Text = 'text',
  Reasoning = 'reasoning',
  ToolInput = 'tool-input',
}

export enum EStreamSubscribeKind {
  Session = 'session',
  Sessions = 'sessions',
}

export enum EStreamCacheOutcome {
  Memory = 'memory',
  Restored = 'restored',
  Empty = 'empty',
  Unusable = 'unusable',
  Timeout = 'timeout',
  Failed = 'failed',
  Resumed = 'resumed',
}

export { EClientSurface as EStreamSurface, EStreamBrowser } from '@dltech/atlas-core'
