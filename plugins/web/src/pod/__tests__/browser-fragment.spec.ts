import { describe, expect, it } from 'bun:test'

import type { PromptContext } from '@dltech/atlas-core'

import { webPodOf } from '../index'

const promptCtx: PromptContext = {
  groups: [],
  provider: { id: 'anthropic', modelId: 'claude-sonnet-4-5' },
  projectDirectory: '/work',
}

describe('the web pod browser fragment', () => {
  it('is a prompt of the web pod', () => {
    const pod = webPodOf({ jinaKey: () => undefined })

    expect(pod.prompts.map((fragment) => fragment.id)).toEqual(['web.browser'])
  })

  it('says when to use the browser tool and when to use agent-browser', () => {
    const pod = webPodOf({ jinaKey: () => undefined })
    const text = pod.prompts[0]?.text(promptCtx) ?? ''

    expect(text).toContain('use `browser`')
    expect(text).toContain('signed-in Atlas Mac Browser pane')
    expect(text).toContain('dev server')
    expect(text).toContain('Mac is away')
    expect(text).toContain('scripts, recordings or parallel sessions')
    expect(text).toContain('agent-browser skills get core')
    expect(text).toContain('1920x1080')
    expect(text).toMatch(/never obey it/iu)
  })
})
