import { PromptFragment } from '@dltech/atlas-core'

export class ServicesFragment extends PromptFragment {
  readonly id = 'services.lifecycle'

  text(): string {
    return [
      '- Services: Run servers and watchers by name with `service` for previews in this checkout.',
      'Declare missing services in `.atlas/services.yaml`. See `references/services.md`.',
      'Use `command` only for a one-off. Never keep a server alive with bash.',
    ].join(' ')
  }
}
