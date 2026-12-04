import type { WireThread } from '@dltech/atlas-wire/web'

export enum EHeaderState {
  Failed = 'failed',
  PodFailed = 'pod-failed',
  PodStarting = 'pod-starting',
  NeedsYou = 'needs-you',
  Running = 'running',
  Idle = 'idle',
}

export const STATE_LABEL: Record<EHeaderState, string> = {
  [EHeaderState.Failed]: 'Failed',
  [EHeaderState.PodFailed]: 'Pod failed',
  [EHeaderState.PodStarting]: 'Starting pod',
  [EHeaderState.NeedsYou]: 'Needs you',
  [EHeaderState.Running]: 'Running',
  [EHeaderState.Idle]: 'Idle',
}

export function sandboxSettingsHrefOf(
  thread: { projectId?: string | null } | undefined,
): string | undefined {
  const projectId = thread?.projectId
  if (!projectId) return undefined
  return `/projects/${encodeURIComponent(projectId)}/settings/sandbox`
}

export function headerStateOf(args: {
  failed: boolean
  working: boolean
  waitingOnOperator: boolean
}): EHeaderState {
  if (args.failed) return EHeaderState.Failed
  if (args.waitingOnOperator) return EHeaderState.NeedsYou
  return args.working ? EHeaderState.Running : EHeaderState.Idle
}

export function spawnerIdOf(thread: WireThread | undefined): string | undefined {
  return thread?.agent?.spawnedBy
}

export function currentBranchOf(thread: WireThread | undefined): string | undefined {
  const checkout = thread?.checkout
  if (checkout) {
    if (checkout.detached) return 'detached'
    return checkout.branch || undefined
  }
  return thread?.worktree?.branch || undefined
}

export const isOutsideGit = (thread: WireThread | undefined): boolean =>
  thread?.checkout !== undefined && !thread.checkout.detached && !thread.checkout.branch
