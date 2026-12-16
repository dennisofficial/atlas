import { PromptFragment } from '@dltech/atlas-core'

import { pathEnvironmentNote } from '../../agent-tools/file-text'

export class PreferDedicatedToolsFragment extends PromptFragment {
  readonly id = 'tools.prefer-dedicated'

  text(): string {
    return [
      'Use the read, grep and glob tools to read and search files.',
      'Use the write, edit and multi_edit tools to create and change files.',
      'Use bash only to run programs, such as tests, builds and git.',
      'Do not read or change a file with cat, head, tail, sed, awk, echo, tee, python or a heredoc, even for a new file or a large one.',
      'The Atlas harness records each read and shows the change to the operator.',
    ].join('\n')
  }
}

export class ParallelToolCallsFragment extends PromptFragment {
  readonly id = 'tools.parallel-calls'

  text(): string {
    return 'Batch independent read-only calls in one response.'
  }
}

export class PathEnvironmentFragment extends PromptFragment {
  readonly id = 'tools.path-environment'

  text(): string {
    return pathEnvironmentNote
  }
}
