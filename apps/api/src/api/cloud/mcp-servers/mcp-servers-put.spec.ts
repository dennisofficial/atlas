import { beforeEach, describe, expect, it } from 'bun:test'
import { db } from '@dltech/atlas-db'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'
import { MCP_SERVER_COLUMNS } from '../../../_lib/mcp-server-columns'
import { SecretCipherService } from '../../../_lib/crypto/secret-cipher.service'
import { EnvService } from '../../../_core/config/env/env.service'
import { putCloudServer } from './mcp-servers-put'

const HEX_KEY = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2'

const USER = 'put-user'

describe('putCloudServer', () => {
  const database = useTestDatabase()
  const cipher = new SecretCipherService(new EnvService({ SECRETS_ENCRYPTION_KEY: HEX_KEY }))
  const rowOf = () =>
    db.orm.public.McpServer.select(...MCP_SERVER_COLUMNS).first({ userId: USER, name: 'docs' })
  const put = (sealedSpec: string) =>
    putCloudServer({
      cipher,
      scope: { userId: USER },
      idPrefix: 'mcp_',
      name: 'docs',
      sealedSpec,
    })

  beforeEach(async () => {
    await seedUser({ db: database().db, id: USER })
  })

  it('clears the icon host when the sealed spec changes and bumps updatedAt as before', async () => {
    await put('first')
    await db.execute(
      db.raw.sql`UPDATE "McpServer" SET "iconHost" = ${'docs.example.com'} WHERE "name" = ${'docs'}`
        .affectedCount()
        .build(),
    )
    const before = await rowOf()
    expect(before?.iconHost).toBe('docs.example.com')

    await put('second')

    const after = await rowOf()
    expect(after?.sealedSpec).toBe('second')
    expect(after?.iconHost).toBeNull()
    expect(after?.updatedAt.getTime()).toBeGreaterThanOrEqual(before?.updatedAt.getTime() ?? 0)
  })

  it('keeps the icon host when the sealed spec is unchanged', async () => {
    await put('first')
    await db.execute(
      db.raw.sql`UPDATE "McpServer" SET "iconHost" = ${'docs.example.com'} WHERE "name" = ${'docs'}`
        .affectedCount()
        .build(),
    )

    await put('first')

    expect((await rowOf())?.iconHost).toBe('docs.example.com')
  })
})
