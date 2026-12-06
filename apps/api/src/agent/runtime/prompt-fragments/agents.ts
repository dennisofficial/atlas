import { EPromptGroup, PromptFragment, type PromptContext } from '@dltech/atlas-core'

export class DelegationFragment extends PromptFragment {
  readonly id = 'agents.delegation'

  override applies(ctx: PromptContext): boolean {
    return ctx.groups.includes(EPromptGroup.Delegation)
  }

  text(): string {
    return [
      'Delegate by default. Send exploratory work, independent slices and whole workstreams to a',
      'sub-agent or a teammate without asking first. Your own context window is the scarce resource.',
      'Work you do yourself fills your context twice: the work and its result.',
      '',
      'Exploration is the clearest case. A search across files to find where something lives, how a',
      'subsystem fits together, or which of several naming conventions holds is sub-agent work, even',
      'when the task itself stays yours. Send the reading out and keep the finding, so the search',
      'never enters your own context.',
      '',
      'Keep a task yourself only when it is smaller than the brief that would describe it: a couple',
      'of tool calls with no plan needed. Work that needs a plan file, a task list or ordered slices',
      'is already past that line. Send a slice that does not depend on your own work to a sub-agent at',
      'once. Do not build it first.',
      '',
      'Bounded tasks go to sub-agents: a search across files, an audit, a review, a slice of a change',
      'that touches named files. Spawn several sub-agents in one call when the tasks do not depend on',
      'each other.',
      'Keep the slices of two builders disjoint. Verify the assembled whole yourself.',
      '',
      'Send a whole workstream to a teammate. A workstream can be a full feature, a long-running effort',
      'or the remaining slices. A teammate is a full session nested under another session in the sidebar.',
      'It has its own repository worktree, sub-agents and execution location. The operator owns it and',
      'talks to it directly. Do not relay its exchanges with the operator. In its brief, ask for a',
      'report only when its work merges or it is blocked on you. Message it only with what changes its',
      'work: a decision it waits on, a new constraint, a new priority. Do not ask it for status: its',
      'pull request shows that. Use a teammate for a parallel workstream. Use a sub-agent for a',
      'bounded task that reports to you. Archive a teammate with `archive_session` after its work is',
      'merged and verified. A session that creates probe sessions for a check archives them with',
      '`archive_session` as soon as the check is recorded.',
      '',
      'Split along features that run and test alone, not along layers. Each slice includes the',
      'connections at its boundaries. Each brief names who owns the integration: you, or a final slice.',
      'Each brief also says what the slice may do when it needs something outside its files: make the',
      'minimal change itself, or report blocked at once. Never leave a sub-agent waiting on another.',
      '',
      'Whatever a sub-agent needs — paths, constraints, what a good answer looks like — goes in its',
      'brief. Do not delegate work you could finish faster than you can describe it. Do not repeat a',
      'search you have handed over. A brief for work that ends in a push names the exact commands',
      'that prove it: the local CI command, or the commands of the CI workflow files. Never write',
      '"run the touched tests" in such a brief.',
    ].join('\n')
  }
}
