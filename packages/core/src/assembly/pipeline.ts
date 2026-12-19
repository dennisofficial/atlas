import { cacheBreakpoints } from './annotators/cache-breakpoints'
import {
  GATEWAY_PROVIDER_ID,
  INFERENCE_PROVIDER_ID,
  requestCacheKey,
} from './annotators/request-cache-key'
import { PINNED_SYSTEM_SLOTS, type PinnedContextSlot } from '../context/pinned'
import type { AdditionalRepo } from '../workspace/additional-repos'
import type { Annotator, Rule } from './rule'
import { agentEndingsBlock } from './rules/agent-endings-block'
import { clippedToolResults } from './rules/clipped-tool-results'
import { compactedHistory } from './rules/compacted-history'
import { corruptImagesDropped, imagesInContext } from './rules/images'
import { messagesFromEvents } from './rules/messages-from-events'
import { noticeOrder } from './rules/notice-order'
import { opensOnUserTurn } from './rules/opens-on-user-turn'
import { pinnedSystemContext } from './rules/pinned-system-context'
import { rotatedHandoff } from './rules/rotated-handoff'
import { runningAgentsBlock, type RunningAgentsSource } from './rules/running-agents-block'
import { runningServicesBlock, type RunningServicesSource } from './rules/running-services-block'
import { runningShellsBlock, type RunningShellsSource } from './rules/running-shells-block'
import { systemPrompt, type PromptSource } from './rules/system-prompt'
import { worktreeBlock } from './rules/worktree-block'

export type AssemblyPipeline = {
  rules: readonly Rule[]
  annotators: readonly Annotator[]
}

export function defaultRules({
  prompt,
  launchDirectory,
  repoRoot,
  additionalRepos,
  runningShells,
  runningServices,
  runningAgents,
  pins = PINNED_SYSTEM_SLOTS,
}: {
  prompt: PromptSource
  launchDirectory: string
  repoRoot?: string | undefined
  additionalRepos?: readonly AdditionalRepo[] | undefined
  runningShells?: RunningShellsSource | undefined
  runningServices?: RunningServicesSource | undefined
  runningAgents?: RunningAgentsSource | undefined
  pins?: readonly PinnedContextSlot[] | undefined
}): readonly Rule[] {
  return [
    systemPrompt({ prompt, launchDirectory }),
    pinnedSystemContext({ pins }),
    messagesFromEvents({ pins }),
    rotatedHandoff(),
    agentEndingsBlock(),
    noticeOrder(),
    compactedHistory(),
    opensOnUserTurn(),
    corruptImagesDropped(),
    imagesInContext(),
    worktreeBlock({ launchDirectory, repoRoot, additionalRepos }),
    runningShellsBlock({ runningShells }),
    ...(runningServices === undefined ? [] : [runningServicesBlock({ runningServices })]),
    ...(runningAgents === undefined ? [] : [runningAgentsBlock({ runningAgents })]),
  ]
}

export function plainRules({
  prompt,
  launchDirectory,
  pins = PINNED_SYSTEM_SLOTS,
  toolResultChars,
}: {
  prompt: PromptSource
  launchDirectory: string
  pins?: readonly PinnedContextSlot[] | undefined
  toolResultChars?: number | undefined
}): readonly Rule[] {
  return [
    systemPrompt({ prompt, launchDirectory }),
    pinnedSystemContext({ pins }),
    messagesFromEvents({ pins }),
    rotatedHandoff(),
    noticeOrder(),
    compactedHistory(),
    ...(toolResultChars === undefined ? [] : [clippedToolResults({ limit: toolResultChars })]),
    opensOnUserTurn(),
    corruptImagesDropped(),
    imagesInContext(),
  ]
}

export function plainPipeline({
  prompt,
  launchDirectory,
  pins,
  toolResultChars,
}: {
  prompt: PromptSource
  launchDirectory: string
  pins?: readonly PinnedContextSlot[] | undefined
  toolResultChars?: number | undefined
}): AssemblyPipeline {
  return {
    rules: plainRules({
      prompt,
      launchDirectory,
      pins,
      ...(toolResultChars === undefined ? {} : { toolResultChars }),
    }),
    annotators: defaultAnnotators(),
  }
}

export function defaultAnnotators(): readonly Annotator[] {
  return [
    cacheBreakpoints(),
    requestCacheKey(),
    requestCacheKey({ providerId: INFERENCE_PROVIDER_ID, optionKey: 'prompt_cache_key' }),
    requestCacheKey({ providerId: GATEWAY_PROVIDER_ID, optionKey: 'sessionId' }),
  ]
}

export function defaultPipeline({
  prompt,
  launchDirectory,
  repoRoot,
  additionalRepos,
  runningShells,
  runningServices,
  runningAgents,
}: {
  prompt: PromptSource
  launchDirectory: string
  repoRoot?: string | undefined
  additionalRepos?: readonly AdditionalRepo[] | undefined
  runningShells?: RunningShellsSource | undefined
  runningServices?: RunningServicesSource | undefined
  runningAgents?: RunningAgentsSource | undefined
}): AssemblyPipeline {
  return {
    rules: defaultRules({
      prompt,
      launchDirectory,
      repoRoot,
      additionalRepos,
      runningShells,
      runningServices,
      runningAgents,
    }),
    annotators: defaultAnnotators(),
  }
}
