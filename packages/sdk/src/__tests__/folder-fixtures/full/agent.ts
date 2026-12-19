import { defineAgent } from '../../../folder'

export default defineAgent({
  model: 'anthropic/claude-opus-4.5',
  providerOptions: { gateway: { user: 'folder-fixture' } },
})
