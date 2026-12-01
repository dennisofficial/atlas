import { describe, expect, it } from 'bun:test'

import { PROBE_FRAGMENT_TEXT, ProbeFragment } from '@dltech/atlas-plugin-sdk/testing'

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

  it('tells the model how to keep a mermaid diagram parseable', () => {
    const prompt = agentHostPrompt({ identity: identityOf })
    const text = prompt({ projectDirectory: '/workspace' })
      .blocks.map((block) => block.text)
      .join('\n\n')
    expect(text).toContain('```mermaid fence')
    expect(text).toContain('double quotes')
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
