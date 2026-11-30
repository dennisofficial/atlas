import 'reflect-metadata'

import { Module, VersioningType } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import type { NestExpressApplication } from '@nestjs/platform-express'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'

import { MCP_ICONS } from '../../host/tokens'
import { McpIconController } from '../mcp-icon.controller'

const FILE = `${'ab'.repeat(32)}.png`

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])

const fakeIcons = {
  bytesOf: async (file: string) =>
    file === FILE ? { bytes: PNG, mediaType: 'image/png' } : undefined,
}

@Module({
  controllers: [McpIconController],
  providers: [{ provide: MCP_ICONS, useValue: fakeIcons }],
})
class IconTestModule {}

describe('GET /v1/mcp-icons/:file', () => {
  let app: NestExpressApplication
  let url = ''

  beforeAll(async () => {
    app = await NestFactory.create<NestExpressApplication>(IconTestModule, { logger: false })
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' })
    await app.listen(0)
    const server: { address(): AddressInfo | string | null } = app.getHttpServer()
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })

  afterAll(async () => {
    await app.close()
  })

  it('serves the bytes with immutable cache and lockdown headers', async () => {
    const response = await fetch(`${url}/v1/mcp-icons/${FILE}`)

    expect(response.status).toBe(200)
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(PNG)
    expect(response.headers.get('content-type')).toBe('image/png')
    expect(response.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('content-security-policy')).toBe("default-src 'none'")
    expect(response.headers.get('cross-origin-resource-policy')).toBe('cross-origin')
  })

  it('answers 404 for a missing file', async () => {
    const response = await fetch(`${url}/v1/mcp-icons/${'cd'.repeat(32)}.png`)
    expect(response.status).toBe(404)
    expect(response.headers.get('cache-control')).toBe('no-store')
  })

  it('answers 404 for a name that is not a content hash', async () => {
    for (const name of [
      'logo.png',
      `${'ab'.repeat(32)}.svg`,
      `${'AB'.repeat(32)}.png`,
      `${'ab'.repeat(31)}.png`,
    ]) {
      expect((await fetch(`${url}/v1/mcp-icons/${name}`)).status).toBe(404)
    }
  })

  it('is not served without the version prefix', async () => {
    expect((await fetch(`${url}/mcp-icons/${FILE}`)).status).toBe(404)
  })
})
