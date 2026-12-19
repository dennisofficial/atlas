import { CODING_GUIDANCE as guidance, PromptFragment, type PromptContext } from '@dltech/atlas-core'
import type { Plugin } from '@dltech/atlas-plugin-sdk'

import { defineSdkPlugin } from './define-plugin'

const list = new Intl.ListFormat('en-GB')

class CodingPrompt extends PromptFragment {
  readonly id = 'coding-agent'

  text(ctx: PromptContext): string {
    const active = new Set(ctx.toolNames)
    const readers = ['read', 'grep', 'glob'].filter((name) => active.has(name))
    const writers = ['write', 'edit', 'multi_edit'].filter((name) => active.has(name))
    const lines: string[] = [
      'You are a coding agent.',
      guidance.honest,
      guidance.evidence,
      guidance.verify,
      guidance.report,
    ]
    if (readers.length) lines.push(`Use ${list.format(readers)} to inspect project files.`)
    if (writers.length) lines.push(`Use ${list.format(writers)} to change files.`)
    if (active.has('bash')) {
      lines.push('Use bash to run programs, such as tests, builds and git.', guidance.checks)
    }
    if (readers.length > 1) lines.push(guidance.batch)
    if (active.has('skill')) lines.push('Load a relevant skill before planning the work.')
    if (active.has('agent_spawn')) {
      lines.push(
        'Pass a self-contained brief to agent_spawn. It runs in the background and its answer arrives as a notice.',
        guidance.delegate,
      )
    }
    if (writers.length || active.has('bash')) {
      lines.push(guidance.destructive, 'If the target is unclear, stop and ask.', guidance.recovery)
    }
    lines.push(guidance.cite)
    return lines.join('\n')
  }
}

export const codingAgentPlugin = (): Plugin =>
  defineSdkPlugin({ name: 'coding-agent', prompts: [new CodingPrompt()] })
