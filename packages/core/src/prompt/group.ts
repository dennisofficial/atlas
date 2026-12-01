export enum EPromptGroup {
  Identity = 'identity',
  Delegation = 'delegation',
  ContextFolder = 'context-folder',
  Grilling = 'grilling',
  Memory = 'memory',
  MainThread = 'main-thread',
}

export const ALL_PROMPT_GROUPS: readonly EPromptGroup[] = Object.values(EPromptGroup)

export const NO_PROMPT_GROUPS: readonly EPromptGroup[] = []

const MAIN_THREAD_ONLY_GROUPS: readonly EPromptGroup[] = [
  EPromptGroup.Delegation,
  EPromptGroup.MainThread,
]

export const SUB_AGENT_PROMPT_GROUPS: readonly EPromptGroup[] = ALL_PROMPT_GROUPS.filter(
  (group) => !MAIN_THREAD_ONLY_GROUPS.includes(group),
)
