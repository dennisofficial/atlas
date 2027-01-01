import type { PluginPodContext, PodBot } from '@dltech/atlas-plugin-sdk'
import { describe, expect, it } from 'bun:test'

import { BotPublishingFragment, githubPod } from '..'

const bot: PodBot = { access: async () => ({ ok: false, reason: 'unused' }) }

const toolNames = (publisher?: PodBot): string[] => {
  const ctx = {
    call: async () => {
      throw new Error('unused')
    },
    ...(publisher === undefined ? {} : { bot: publisher }),
  } as unknown as PluginPodContext
  return (githubPod.tools?.(ctx) ?? []).map((tool) => tool.name)
}

describe('a bot session', () => {
  it('offers publish_branch beside the subscription tool', () => {
    expect(toolNames(bot)).toEqual(['subscription', 'publish_branch'])
  })

  it('is the only session that is offered publish_branch', () => {
    expect(toolNames()).toEqual(['subscription'])
  })

  it('tells the agent to publish with the tool and to use gh for the pull request', () => {
    const text = new BotPublishingFragment().text()
    expect(text).toContain('publish_branch')
    expect(text).toContain('`gh`')
  })

  it('leaves the fragment out of the prompts every session gets', () => {
    const ids = (githubPod.prompts ?? []).map((prompt) => prompt.id)
    expect(ids).not.toContain(new BotPublishingFragment().id)
  })
})
