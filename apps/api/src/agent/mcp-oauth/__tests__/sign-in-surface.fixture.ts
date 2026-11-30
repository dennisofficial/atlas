import { EReturnSurface } from '@dltech/atlas-core'
import type { Db } from '@dltech/atlas-db'
import type { TestDatabase } from '@dltech/atlas-db/testing'

import { seedOwner } from '../../config/__tests__/config-reader.fixture'
import { MCP_OAUTH_CALLBACK_PATH } from '../callback'
import { returnPathOf } from '../redirect'
import type { McpReturnTarget } from '../types'
import { returnsOver, seedPending } from './callback.fixture'
import { WEB_ORIGIN, seedCloudServer } from './fixtures'

const AUTHORIZE_URL = 'https://auth.example.com/authorize?state=state-1'

export const RETURN_QUERY = 'atlasReturn=connected&atlasState=state-1'

export function webOf(path: string): string {
  return `${WEB_ORIGIN}${path}?${RETURN_QUERY}`
}

export const seededOf =
  (testDb: () => TestDatabase) =>
  async (args: { db?: Db; id?: string; target?: McpReturnTarget } = {}) => {
    const db = args.db ?? testDb().db
    await seedOwner(db)
    await seedCloudServer({ db, name: 'posthog' })
    await seedPending({
      db,
      id: args.id ?? 'state-1',
      mcpServerId: 'srv-posthog',
      ...(args.target === undefined ? {} : { target: args.target }),
    })
    return db
  }

export const startReturnOf = async (args: { db: Db; surface: EReturnSurface; port?: number }) => {
  const returns = returnsOver(args.db)
  await returns.begin({
    flow: 'mcp',
    state: 'state-1',
    providerUrl: AUTHORIZE_URL,
    callbackPath: MCP_OAUTH_CALLBACK_PATH,
    webPath: returnPathOf({ kind: 'session', id: 'ses_1' }),
  })
  return await returns.start({ state: 'state-1', surface: args.surface, port: args.port })
}
