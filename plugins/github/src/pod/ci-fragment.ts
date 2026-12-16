import { EPromptGroup, PromptFragment, type PromptContext } from '@dltech/atlas-core'

export class CiFeedFragment extends PromptFragment {
  readonly id = 'github.ci-feed'

  override applies(ctx: PromptContext): boolean {
    return ctx.groups.includes(EPromptGroup.MainThread)
  }

  text(): string {
    return [
      '- Subscriptions: External events wake subscribed threads. Use `subscription` with action `list` for providers. See `references/subscriptions.md`.',
      '  After opening or pushing to a PR, subscribe to `github.pull-request` and end your turn. Never poll. Use `github.workflow-run` for one run.',
      '  Follow the latest CI notice. Never wait on a finished run. A failed check does not remove a PR from the merge queue. A notice that needs no action gets one line.',
      '  Assign each actionable PR round to one fresh `ci` sub-agent. Include the PR, branch, reviewed commit, current head and local CI commands. Keep replies and publication on this thread.',
    ].join('\n')
  }
}
