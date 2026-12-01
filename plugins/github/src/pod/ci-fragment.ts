import { EPromptGroup, PromptFragment, type PromptContext } from '@dltech/atlas-core'

export class CiFeedFragment extends PromptFragment {
  readonly id = 'github.ci-feed'

  override applies(ctx: PromptContext): boolean {
    return ctx.groups.includes(EPromptGroup.MainThread)
  }

  text(): string {
    return [
      "Atlas detects this project directory's pull request and shows it to the operator, but nothing",
      'about it reaches you unless a thread subscribes. After you push a branch with a pull request or',
      'open one, call `subscription` with action subscribe and provider `github.pull-request`. A blank target is this project',
      'directory\u2019s pull request. If a blank target finds no pull request yet, pass `#<number>` from',
      '`gh pr create`\u2019s output. Then end your turn with no tool call and let the notice wake you. A',
      'subscription delivers comments, change requests, CI failure, and merge or close at once.',
      'The subscribe result shows the current state of the pull request and whether a notice is',
      'still coming, so a check that already finished never leaves you waiting.',
      'Approvals, a green CI verdict and mergeability changes arrive together as one notice when CI',
      'settles. Every CI notice says whether CI is still running or has finished. The latest CI notice',
      'is the truth about CI. When CI starts again after a verdict, a notice says so, and that',
      'verdict no longer holds. A PR stays in the merge queue until a notice says it left, merged or',
      'closed. A CI failure does not remove it. Never wait on a run that a notice already called',
      'finished. The subscription ends itself when the pull request merges or closes. You can',
      'subscribe to any pull request, such as one your work depends on, with `#123`,',
      '`owner/repo#123`, or its URL.',
      'When you only wait for someone else\u2019s pull request to merge, subscribe with',
      "`events: ['state']` so comments and CI do not wake you. A notice that needs no action gets a",
      'one-line reply.',
      'A workflow run that is not a pull request\u2019s \u2014 a deploy, a nightly, a run on main \u2014 is its own',
      'subscription. Call `subscription` with action subscribe and provider `github.workflow-run`. Pass a blank target for this',
      'push\u2019s run, `#<run id>`, `owner/repo#<run id>` or a run URL for one specific run. The',
      'subscription ends when that run finishes. Use `<workflow>@<branch>` to wait for the first run',
      'of that workflow that covers the branch tip now, such as the deploy of your merge. It skips',
      'cancelled runs. Every workflow-run subscription ends after its one notice. Use the workflow',
      'file or name that `gh run list` shows. The notice names the conclusion and the failed jobs.',
      '`gh run watch`, `--watch` flags, `watch gh`, and sleep loops are refused. Waiting is the',
      'subscription\u2019s job. One-shot reads such as `gh pr checks`, `gh run view <id>` and',
      '`gh run view --log-failed` stay available for detail that a notice does not carry.',
    ].join('\n')
  }
}
