import type { Command, CommandHandler, ControlCommandHandler } from '@dltech/atlas-commands'

import { artifacts } from './artifacts/spec'
import { cancelResize, cancelResizeArgs } from './cancel-resize/spec'
import { help } from './help/spec'
import { mcp } from './mcp/spec'
import { model } from './model/spec'
import { renameHandlerOf, type RenamePlane, type SessionNameSuggester } from './rename/control'
import { resize, RESIZE_MAX_DISK_GB, resizeArgs } from './resize/spec'
import { resume } from './resume/spec'
import { resumeHandler } from './resume/pod'
import { rotate } from './rotate/spec'
import { rotateHandler } from './rotate/pod'
import { rename } from './rename/spec'
import { REFUSAL_REPLACE_POD_TEXT, replacePod, replacePodArgs } from './replace-pod/spec'
import { shells } from './shells/spec'
import { skills } from './skills/spec'
import { rewindHandler } from './rewind/pod'
import { rewind } from './rewind/spec'
import { summariseHandler } from './summarise/pod'
import { summarise } from './summarise/spec'

export const nativeCommands: readonly Command[] = [
  rewind,
  rename,
  summarise,
  rotate,
  resume,
  resize,
  cancelResize,
  replacePod,
  model,
  help,
  skills,
  mcp,
  shells,
  artifacts,
]

export const nativeCommandHandlers: ReadonlyMap<string, CommandHandler<unknown>> = new Map([
  [rewind.inboxKind, rewindHandler],
  [summarise.inboxKind, summariseHandler],
  [rotate.inboxKind, rotateHandler],
  [resume.inboxKind, resumeHandler],
])

export const nativeControlHandlersOf = (deps: {
  suggestName: SessionNameSuggester
}): ReadonlyMap<string, ControlCommandHandler<RenamePlane, unknown>> =>
  new Map([[rename.spec.name, renameHandlerOf(deps)]])

export type { RenamePlane, SessionNameSuggester } from './rename/control'

export {
  artifacts,
  cancelResize,
  cancelResizeArgs,
  help,
  mcp,
  model,
  rename,
  replacePod,
  replacePodArgs,
  REFUSAL_REPLACE_POD_TEXT,
  RESIZE_MAX_DISK_GB,
  resize,
  resizeArgs,
  shells,
  skills,
}
export type { ResizeArgs } from './resize/spec'
export { REFUSAL_RENAME_NO_SUGGESTION } from './rename/spec'
export { REFUSAL_RESIZE_USAGE } from './resize/spec'
export {
  REFUSAL_NOT_A_MESSAGE,
  REFUSAL_NOTHING_TO_REWIND,
  REFUSAL_REWIND_NEEDS_LINE,
  rewindTargetOf,
} from './rewind/spec'
export { rotate, rotateArgs } from './rotate/spec'
export { REFUSAL_RESUME_TEXT, resume, resumeArgs } from './resume/spec'
export { REFUSAL_RESUME_AGENT, resumeMarkedDraft, resumeNow } from './resume/pod'
export { REFUSAL_SUMMARISE_ARGS, summariseArgs } from './summarise/spec'
export {
  REFUSAL_EMPTY_SUMMARY,
  REFUSAL_NO_MODEL,
  REFUSAL_SUMMARY_FAILED,
} from './summarise/pod'
export {
  CARRIED_REQUEST_HEADING,
  CARRIED_REQUEST_PREFACE,
  SUMMARY_TIMEOUT_MS,
  summaryRequestCharsOf,
  withCarriedRequest,
  writeSummary,
} from './summarise/write'
export {
  TranscriptOverflowError,
  writeWithFittingTranscript,
} from './compaction/transcript-retry'
export type { FittingTranscriptWrite } from './compaction/transcript-retry'
export {
  FALLBACK_MESSAGES_CHARS,
  FALLBACK_OVERFLOW_CAUSE,
  FALLBACK_TRANSCRIPT_CHARS,
  fallbackBriefOf,
} from './rotate/fallback-brief'
export {
  REFUSAL_ROTATE_FAILED,
  REFUSAL_ROTATE_NO_MODEL,
  REFUSAL_ROTATE_NOTHING,
  REFUSAL_ROTATE_UNCHANGED,
  ROTATE_TIMEOUT_MS,
  rotateNow,
} from './rotate/pod'
