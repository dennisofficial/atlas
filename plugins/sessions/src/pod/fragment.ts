import { EPromptGroup, PromptFragment, type PromptContext } from '@dltech/atlas-core'

export class PeerSessionsFragment extends PromptFragment {
  readonly id = 'sessions.peers'

  override applies(ctx: PromptContext): boolean {
    return ctx.groups.includes(EPromptGroup.MainThread)
  }

  text(ctx: PromptContext): string {
    return [
      'Each of the operator\u2019s sessions is independent, with its own sandbox, clone and threads. A',
      'spawned session can commit on its own worktree branch, push it and open a pull request with',
      '`gh`. It reports back only when its brief asks. `spawn_session` creates a top-level session.',
      '`spawn_teammate` creates a teammate nested under this one. `spawnedBy` on a session is',
      'provenance only.',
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
      'not its owner. Report the outcome to the operator in your own thread.',
      '',
      'Message that session with `send_message` to "parent" in three cases: the brief asks for a',
      'report, you are blocked on it, or it asked you a question. It sees none of your steps, so write',
      'the outcome in a few lines and link the pull request. Send news that another teammate needs',
      'straight to that teammate by its session id. Keep everything else in your own thread: each',
      'message wakes the receiver and costs it a turn. Stop messaging a session once it is archived.',
    ]
  }
}
