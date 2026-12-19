import { defineAgent } from '@byatlas/agent-sdk/folder'

export default defineAgent({
  model: 'anthropic/claude-opus-4.5',
  providerOptions: { gateway: { tags: ['agent-folder-example'] } },
})
