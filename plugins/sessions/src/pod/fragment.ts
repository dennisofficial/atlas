import { EPromptGroup, PromptFragment, type PromptContext } from '@dltech/atlas-core'

export class PeerSessionsFragment extends PromptFragment {
  readonly id = 'sessions.peers'

  override applies(ctx: PromptContext): boolean {
    return ctx.groups.includes(EPromptGroup.MainThread)
  }

  text(ctx: PromptContext): string {
    const sessions =
      '- Teammates: Use `spawn_teammate` for an independent workstream in its own sandbox or `spawn_session` for a top-level session. Ask for a report in the brief.'
    const spawner = ctx.spawner
    if (!spawner) return sessions
    const title = spawner.title === null ? '' : ` (${spawner.title})`
    return [
      sessions,
      `  Session ${spawner.sessionId}${title} created this one. It is not its owner. Report the outcome to the operator in your own thread.`,
      '  Use `send_message` to "parent" only for a requested report, a blocker or an answer. Send relevant updates directly to teammates by session id. Do not message archived sessions.',
    ].join('\n')
  }
}
