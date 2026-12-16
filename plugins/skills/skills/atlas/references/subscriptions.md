# Subscriptions

A subscription wakes a thread when an external event occurs. Seeing a pull request in the sidebar does not subscribe the thread.

Use `subscription` with action `list` to see current subscriptions and available providers. Use `subscribe` with a `provider` and optional `target`. Use `unsubscribe` with the returned `subscriptionId` to stop early. Subscribing again to the same target returns the existing subscription. A completed target sends its final notice immediately.

## GitHub pull requests

After you open a PR or push to its branch, use `subscription` with this input. Omit the target for this checkout's PR, or supply a PR URL or `owner/repo#number`.

```json
{ "action": "subscribe", "provider": "github.pull-request" }
```

End the turn after subscribing. The response gives the current state. Further notices include CI changes, comments, reviews, conflicts, merge queue changes and closure. Do not poll, use `--watch` or wait for a run that already finished. Use `gh pr checks` once if the notice lacks a detail.

The latest CI notice replaces earlier verdicts. If CI restarts, the earlier result no longer applies. A CI failure alone does not mean a PR left the merge queue. Check the queue notice. If no action is needed, keep the reply to one line.

### Handle feedback

Group related notices. For each actionable round, start one fresh `ci` sub-agent in this checkout. Send the PR, branch, reviewed commit, current head, feedback, scope, rules and exact local CI commands. Forward new items to that agent with `send_message`. Do not start a second writer.

The sub-agent verifies each claim, reproduces failures locally, fixes confirmed issues and reports evidence. It does not publish. The parent checks that evidence and the current head, runs all required local checks and pushes once when they pass. The parent owns subscriptions, replies, thread resolution, commits and merges. Explain each fix or decline before resolving a review thread.

## GitHub workflow runs

For a deploy, nightly or other run, use `github.workflow-run`. Supply a run URL, a run id or a workflow selector. Omit `target` for the latest run of the pushed commit.

```json
{ "action": "subscribe", "provider": "github.workflow-run", "target": "release.yml@main" }
```

A `workflow@branch` selector waits for the first matching run that covers the branch tip at subscription time. A workflow subscription ends after one notice with the conclusion and failed jobs. Use `gh run view` for any missing detail.
