import { PromptFragment } from '@dltech/atlas-core'

export class ServicesFragment extends PromptFragment {
  readonly id = 'services.lifecycle'

  text(): string {
    return [
      'Start every dev server, watcher or other long-running process by name from',
      '`.atlas/services.yaml`, with `service` action `start` and `name`. If the project has no',
      'declaration that fits, add one to `.atlas/services.yaml` - command, working directory, port,',
      'setup, needs, env - and start it by name instead of running it ad hoc. Use `service` with a',
      '`command` only for a one-off. Never keep a server alive with bash `&`, `nohup`,',
      '`background: true` or a raised bash `timeoutMs`. A declared service runs in the checkout you',
      'stand in, so in a worktree it runs that worktree\u2019s code with its own process, port and URL.',
    ].join('\n')
  }
}
