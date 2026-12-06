import { EPromptGroup, PromptFragment, type PromptContext } from '@dltech/atlas-core'

export class PeerSessionsFragment extends PromptFragment {
  readonly id = 'sessions.peers'

  override applies(ctx: PromptContext): boolean {
    return ctx.groups.includes(EPromptGroup.MainThread)
  }

  text(ctx: PromptContext): string {
    return [
      'The operator\u2019s sessions are independent: each one has its own sandbox, its own clone and its',
      'own threads. A spawned session can commit on its own worktree branch, push it and open a pull',
      'request with `gh`. It reports back only when its brief asks. `spawn_session` creates a',
      'top-level session and `spawn_teammate` creates a teammate nested under this one. `spawnedBy`',
      'on a session is provenance only.',
      ...this.creatorLine(ctx),
    ].join('\n')
  }

  private creatorLine(ctx: PromptContext): string[] {
    const spawner = ctx.spawner
    if (spawner === undefined) return []
    const title = spawner.title === null ? '' : ` (${spawner.title})`
    return [
      '',
      `The session ${spawner.sessionId}${title} created this one. It is the origin of this session,`,
      'not its owner. Report the outcome to the operator in your own thread. Message it with',
      '`send_message` to "parent" only when the brief asks for a report, when you are blocked on it,',
      'or when it asked you a question. Send no acknowledgement, thanks or progress update: each',
      'message wakes it and costs it a turn. Write the outcome in a few lines, none of your steps,',
      'because none of them are in its history. Link the pull request for the detail. Never',
      'message it after it is archived.',
    ]
  }
}
