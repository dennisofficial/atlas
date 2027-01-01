import { describe, expect, it } from 'bun:test'

import { SUB_AGENT_PROMPT_GROUPS, type EPromptGroup } from '@dltech/atlas-core'
import { builtInSkillEntry } from '@dltech/atlas-plugin-skills/pod'
import { PROBE_FRAGMENT_TEXT, ProbeFragment } from '@dltech/atlas-plugin-sdk/testing'

import { composedPluginsOf } from '../../registered-plugins'
import { agentHostPrompt } from '../prompt'

const identity = { id: 'anthropic', modelId: 'claude-sonnet-4-5' }
const identityOf = () => identity

describe('agentHostPrompt', () => {
  it('compiles the builtin fragments into a non-empty system prompt', () => {
    const prompt = agentHostPrompt({ identity: identityOf })
    const compiled = prompt({ projectDirectory: '/workspace' })
    const text = compiled.blocks.map((block) => block.text).join('\n\n')
    expect(text.length).toBeGreaterThan(0)
    expect(text).toContain('You are Atlas')
  })

  it('names the render capabilities the client draws', () => {
    const prompt = agentHostPrompt({ identity: identityOf })
    const text = prompt({ projectDirectory: '/workspace' })
      .blocks.map((block) => block.text)
      .join('\n\n')
    expect(text).toContain('```mermaid fence')
    expect(text).toContain('Write math as $$…$$')
    expect(text).toContain('Point at code as path:line')
  })

  it('names the file tools the model reads and edits with', () => {
    const prompt = agentHostPrompt({ identity: identityOf })
    const text = prompt({ projectDirectory: '/workspace' })
      .blocks.map((block) => block.text)
      .join('\n\n')
    const sentenceFrom = (opening: string): string => {
      const sentence = text.split(/(?<=\.)\s+/).find((entry) => entry.startsWith(opening))
      expect(typeof sentence).toBe('string')
      return sentence ?? ''
    }
    expect(sentenceFrom('Use the read, grep and glob tools')).toContain('to read and search files')
    expect(sentenceFrom('Use the write, edit and multi_edit tools')).toContain(
      'to create and change files',
    )
    expect(text).toContain('Use bash only to run programs, such as tests, builds and git.')
    expect(text).toContain(
      'Do not read or change a file with cat, head, tail, sed, awk, echo, tee, python or a heredoc',
    )
  })

  it('memoizes the compiled prompt per project directory', () => {
    const prompt = agentHostPrompt({ identity: identityOf })
    const first = prompt({ projectDirectory: '/workspace' })
    expect(prompt({ projectDirectory: '/workspace' })).toBe(first)
  })

  it('reads the identity at compile time so a swapped model changes the fragments', () => {
    let current = identity
    const prompt = agentHostPrompt({ identity: () => current })
    const textOf = (): string =>
      prompt({ projectDirectory: '/workspace' })
        .blocks.map((block) => block.text)
        .join('\n\n')
    expect(textOf()).not.toContain('Write the answer as message text at the end of every turn')
    current = { id: 'openrouter', modelId: 'moonshotai/kimi-k2' }
    expect(textOf()).toContain('Write the answer as message text at the end of every turn')
  })
})

describe('agentHostPrompt with plugin fragments', () => {
  it('joins a plugin fragment into the compiled prompt', () => {
    const text = agentHostPrompt({ identity: identityOf, extraFragments: [new ProbeFragment()] })({
      projectDirectory: '/workspace',
    })
      .blocks.map((block) => block.text)
      .join('\n\n')
    expect(text).toContain(PROBE_FRAGMENT_TEXT)
  })

  it('refuses two plugin fragments with one id', () => {
    const build = () =>
      agentHostPrompt({
        identity: identityOf,
        extraFragments: [new ProbeFragment(), new ProbeFragment()],
      })
    expect(build).toThrow('two prompt fragments are registered as "probe-fragment"')
  })
})

describe('agentHostPrompt for a sub-agent', () => {
  const plugins = composedPluginsOf({
    jinaApiKey: undefined,
    databaseUrl: 'postgres://u:p@localhost/atlas',
    secretsEncryptionKey: 'k'.repeat(64),
  })
  const compiledOf = (groups: readonly EPromptGroup[] | undefined) =>
    agentHostPrompt({
      identity: identityOf,
      extraFragments: plugins.pod.prompts,
      ...(groups === undefined ? {} : { groups }),
    })({ projectDirectory: '/workspace' })
  const main = compiledOf(undefined)
  const subAgent = compiledOf(SUB_AGENT_PROMPT_GROUPS)
  const idsOf = (compiled: typeof main): readonly string[] => compiled.parts.map((part) => part.id)
  const textOf = (compiled: typeof main): string =>
    compiled.blocks.map((block) => block.text).join('\n\n')

  const subAgentOnly = [
    'agents.delegation',
    'crew.subagents',
    'memory.instructions',
    'github.ci-feed',
    'operator.input',
    'plan.task-list',
    'sessions.peers',
    'routines.schedule',
    'tools.advisor',
  ]

  it('drops the guidance for tools a sub-agent does not have', () => {
    for (const id of subAgentOnly) {
      expect(idsOf(main)).toContain(id)
      expect(idsOf(subAgent)).not.toContain(id)
    }
  })

  it('lists only available features and keeps the tutorials out of both prompts', () => {
    for (const compiled of [main, subAgent]) {
      const index = textOf(compiled).split('## Atlas features')[1] ?? ''
      for (const feature of [
        'Skills',
        'Services',
        'Web',
        'Artifacts',
        'Images',
        'Background shells',
        'Backlog',
      ]) {
        expect(index).toContain(`- ${feature}:`)
      }
      for (const feature of [
        'Advisor',
        'Task list',
        'Subscriptions',
        'Memory',
        'Routines',
        'Teammates',
        'Sub-agents',
        'Private input',
      ]) {
        expect(index.includes(`- ${feature}:`)).toBe(compiled === main)
      }
      expect(index).not.toContain('window.atlas.storage')
      expect(index).not.toContain('"outDir"')
    }
  })

  it('points only to text pages shipped in the Atlas skill', () => {
    const pages = builtInSkillEntry('atlas')
      ?.files.filter((file) => file.isText)
      .map((file) => file.path)
    const paths = [...textOf(main).matchAll(/`(references\/[\w-]+\.md)`/g)].map((match) => match[1])
    expect(paths).toContain('references/artifacts.md')
    expect(paths).toContain('references/subscriptions.md')
    expect(paths).toContain('references/routines.md')
    expect(paths).toContain('references/backlog.md')
    for (const path of paths) expect(pages).toContain(path)
  })

  it('keeps the envelope, safety, tool, shell and service fragments', () => {
    for (const id of [
      'envelope.contract',
      'safety.destructive-actions',
      'safety.git-etiquette',
      'tools.prefer-dedicated',
      'tools.path-environment',
      'shells.background',
      'services.lifecycle',
    ]) {
      expect(idsOf(subAgent)).toContain(id)
    }
  })

  it('speaks to the parent rather than the operator, and says less than the main thread', () => {
    expect(textOf(subAgent)).toContain('You are Atlas')
    expect(textOf(subAgent)).toContain('Before a delete or overwrite')
    expect(textOf(subAgent)).not.toContain('spawn_teammate')
    expect(textOf(subAgent).length).toBeLessThan(textOf(main).length)
  })
})
