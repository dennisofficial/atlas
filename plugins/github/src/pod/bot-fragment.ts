import { PromptFragment } from '@dltech/atlas-core'

export class BotPublishingFragment extends PromptFragment {
  readonly id = 'github.bot-publishing'

  text(): string {
    return [
      '- Publishing: This session publishes as the Atlas bot. Commit with `git commit`, then publish with `publish_branch` instead of `git push`. Open, comment on and merge pull requests with `gh`; they come from the bot.',
      '  `publish_branch` gives the commits new SHAs. To update a published branch, merge the base branch into it. Do not rebase or amend published commits.',
      '  The bot is the git `user.name` of this session. Its comments and reviews are your own, so they need no reply.',
    ].join('\n')
  }
}
