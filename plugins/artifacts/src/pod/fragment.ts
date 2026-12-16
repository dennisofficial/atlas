import { PromptFragment } from '@dltech/atlas-core'

export class ArtifactsFragment extends PromptFragment {
  readonly id = 'artifacts.tools'

  text(): string {
    return '- Artifacts: Publish a small public app at a fixed URL. Visitors share its data. See `references/artifacts.md`.'
  }
}
