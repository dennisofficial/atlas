import type { Db } from '@dltech/atlas-db'
import type { MediaStore } from '@dltech/atlas-media'

import type { AgentHostEnv } from '../config/env'
import { ContextDevClient } from './context-dev'
import { McpIconService } from './mcp-icon-service'

export const mcpIconServiceOf = (args: {
  env: Pick<AgentHostEnv, 'contextDevApiKey' | 'publicUrl'>
  db: Db
  media: MediaStore | undefined
  background: { keepAlive(work: Promise<unknown>): void }
}): McpIconService => {
  const fetchOf = (input: string, init?: RequestInit) => fetch(input, init)
  return new McpIconService({
    db: args.db,
    media: args.media,
    fetch: fetchOf,
    brand: new ContextDevClient({ apiKey: args.env.contextDevApiKey, fetch: fetchOf }),
    publicUrl: args.env.publicUrl,
    background: args.background,
  })
}
