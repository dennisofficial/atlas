import { EPromptGroup, PromptFragment, type PromptContext } from '@dltech/atlas-core'

const SUB_AGENT_LINES = [
  'Your answer reaches the agent that started you only after your last background shell ends.',
  'Write the full answer in the turn that follows that ending. Stop a shell you no longer need',
  'with shell_kill, and start a server with `service`, not a background shell.',
]

export class BackgroundShellsFragment extends PromptFragment {
  readonly id = 'shells.background'

  text(ctx: PromptContext): string {
    return [
      'A background shell ends on its own, even after your turn ends, and its ending wakes you.',
      'Never poll, sleep or loop to wait for one.',
      ...(ctx.groups.includes(EPromptGroup.MainThread) ? [] : SUB_AGENT_LINES),
    ].join('\n')
  }
}
