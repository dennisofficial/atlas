import { describe, expect, it } from 'bun:test'
import { EPromptGroup, promptContextFor } from '@dltech/atlas-core'

import { ArtifactsFragment } from '../fragment'
import { invoke, rig, textOf } from './support'

const call = async (args: { harness: ReturnType<typeof rig>; input: unknown }) =>
  await invoke({ rig: args.harness, name: 'artifact_data', input: args.input })

describe('artifact_data', () => {
  it('writes, reads, lists and deletes a key', async () => {
    const harness = rig()

    const set = await call({
      harness,
      input: { name: 'demo', action: 'set', key: 'greeting', value: { hello: 'world' } },
    })
    expect(set.ok).toBe(true)

    const got = await call({ harness, input: { name: 'demo', action: 'get', key: 'greeting' } })
    expect(textOf(got)).toContain('"hello": "world"')

    const listed = await call({ harness, input: { name: 'demo', action: 'list' } })
    expect(textOf(listed)).toContain('greeting')

    const removed = await call({
      harness,
      input: { name: 'demo', action: 'delete', key: 'greeting' },
    })
    expect(textOf(removed)).toContain('Deleted greeting')

    const missing = await call({ harness, input: { name: 'demo', action: 'get', key: 'greeting' } })
    expect(textOf(missing)).toContain('has no data at greeting')
  })

  it('reports an unset key as null without failing', async () => {
    const harness = rig()

    const outcome = await call({ harness, input: { name: 'demo', action: 'get', key: 'nope' } })

    expect(outcome.ok).toBe(true)
    expect(outcome.ok ? outcome.output : undefined).toEqual({ entry: null })
  })

  it.each([
    { label: 'an Error', thrown: new TypeError('the store is down'), reason: 'the store is down' },
    {
      label: 'an object with a message',
      thrown: { message: 'the store is down' },
      reason: '[object Object]',
    },
  ])('refuses with the reason when the store throws $label', async ({ thrown, reason }) => {
    const harness = rig()
    harness.artifacts.port.data.get = async () => {
      throw thrown
    }

    const outcome = await call({ harness, input: { name: 'demo', action: 'get', key: 'a' } })

    expect(outcome).toEqual({ ok: false, reason })
  })

  it('refuses set without a key or a value', async () => {
    const harness = rig()

    const noKey = await call({ harness, input: { name: 'demo', action: 'set', value: 1 } })
    expect(textOf(noKey)).toContain('needs key')

    const noValue = await call({ harness, input: { name: 'demo', action: 'set', key: 'a' } })
    expect(textOf(noValue)).toContain('needs value')
  })
})

describe('the prompt fragment', () => {
  it('points at the artifact tools and the atlas reference page', () => {
    const fragment = new ArtifactsFragment()
    const text = fragment.text()

    expect(fragment.id).toBe('artifacts.tools')
    expect(text.startsWith('- Artifacts: ')).toBe(true)
    expect(text).toContain('public app at a fixed URL')
    expect(text).toContain('Visitors share')
    expect(text).toContain('references/artifacts.md')
    expect(text).not.toContain('window.atlas.storage')
    expect(text).not.toContain('\n')
  })

  it('applies to a sub-agent prompt as well as the main thread', () => {
    const context = promptContextFor({
      groups: [EPromptGroup.ContextFolder],
      provider: { id: 'anthropic', modelId: 'anthropic/claude' },
      projectDirectory: '/work/repo',
    })
    expect(new ArtifactsFragment().applies(context)).toBe(true)
  })
})
