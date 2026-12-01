import { PromptFragment } from '@dltech/atlas-core'

export class BackgroundShellsFragment extends PromptFragment {
  readonly id = 'shells.background'

  text(): string {
    return [
      'A background shell ends on its own, even after your turn ends, and its ending wakes you.',
      'Never poll, sleep or loop to wait for one.',
    ].join('\n')
  }
}
