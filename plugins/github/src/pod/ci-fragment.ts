import { EPromptGroup, PromptFragment, type PromptContext } from '@dltech/atlas-core'

export class CiFeedFragment extends PromptFragment {
  readonly id = 'github.ci-feed'

  override applies(ctx: PromptContext): boolean {
    return ctx.groups.includes(EPromptGroup.MainThread)
  }

  text(): string {
    return [
      'Atlas detects this project directory\u2019s pull request and shows it to the operator, but nothing',
      'about it reaches you unless a thread subscribes. After you push a branch with a pull request or',
      'open one, call `subscription` with action subscribe and provider `github.pull-request`, then end',
      'your turn with no tool call and let the notice wake you.',
      'Approvals, a green CI verdict and mergeability changes arrive together as one notice when CI',
      'settles. Every CI notice says whether CI is still running or has finished. The latest CI notice',
      'is the truth about CI. When CI starts again after a verdict, a notice says so, and that verdict',
      'no longer holds. A pull request stays in the merge queue until a notice says it left, merged or',
      'closed, and a CI failure does not remove it. Never wait on a run that a notice already called',
      'finished. A notice that needs no action gets a one-line reply.',
      'When a CI notice reports a failure, reproduce it locally before you change anything. Fix it,',
      'run every local CI command again, and push only when all of them pass. Never push a guess to',
      'see what CI says.',
      'A workflow run that is not a pull request\u2019s - a deploy, a nightly, a run on main - is its own',
      'subscription, provider `github.workflow-run`, and it ends after its one notice. Use',
      '`<workflow>@<branch>` to wait for the first run of that workflow that covers the branch tip',
      'now, such as the deploy of your merge. The notice names the conclusion and the failed jobs.',
      '`gh run watch`, `--watch` flags, `watch gh` and sleep loops are refused: waiting is the',
      'subscription\u2019s job. One-shot reads such as `gh pr checks` and `gh run view <id>` stay available',
      'for detail a notice does not carry.',
    ].join('\n')
  }
}
