export enum EDeedRealm {
  Path = 'path',
  GitRef = 'git-ref',
  GitWorktree = 'git-worktree',
  Remote = 'remote',
  Process = 'process',
  Package = 'package',
}

export enum EDeed {
  Routine = 'routine',
  ReadOnly = 'read-only',
  WriteFile = 'write-file',
  FastForward = 'fast-forward',
  RemovePath = 'remove-path',
  DiscardWorkingTree = 'discard-working-tree',
  RewriteHistory = 'rewrite-history',
  DropRecovery = 'drop-recovery',
  DeleteBranch = 'delete-branch',
  ForcePush = 'force-push',
  MutateStash = 'mutate-stash',
  RemoveWorktree = 'remove-worktree',
  AddWorktree = 'add-worktree',
  CleanUntracked = 'clean-untracked',
  MutateDependencies = 'mutate-dependencies',
  KillProcess = 'kill-process',
  SendOutbound = 'send-outbound',
  PublishArtifact = 'publish-artifact',
  DeployEnvironment = 'deploy-environment',
  Unreadable = 'unreadable',
}

export type DeedTarget = { realm: EDeedRealm; value: string }

export type Deed = {
  action: EDeed
  toolName: string
  targets: readonly DeedTarget[]
  cwd: string | undefined
  summary: string
}
