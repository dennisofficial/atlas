import 'reflect-metadata'

import { Module, VersioningType } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import type { NestExpressApplication } from '@nestjs/platform-express'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'

import { PROJECT_PHOTOS } from '../../host/tokens'
import { ProjectPhotoController } from '../project-photo.controller'

const FILE = `${'ab'.repeat(32)}.webp`

const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3])

const fakePhotos = {
  bytesOf: async (file: string) => (file === FILE ? WEBP : undefined),
}

@Module({
  controllers: [ProjectPhotoController],
  providers: [{ provide: PROJECT_PHOTOS, useValue: fakePhotos }],
})
class PhotoTestModule {}

describe('GET /v1/project-photos/:file', () => {
  let app: NestExpressApplication
  let url = ''

  beforeAll(async () => {
    app = await NestFactory.create<NestExpressApplication>(PhotoTestModule, { logger: false })
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' })
    await app.listen(0)
    const server: { address(): AddressInfo | string | null } = app.getHttpServer()
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })

  afterAll(async () => {
    await app.close()
  })

  it('serves the bytes as webp with immutable cache and lockdown headers', async () => {
    const response = await fetch(`${url}/v1/project-photos/${FILE}`)

    expect(response.status).toBe(200)
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(WEBP)
    expect(response.headers.get('content-type')).toBe('image/webp')
    expect(response.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('content-security-policy')).toBe("default-src 'none'")
    expect(response.headers.get('cross-origin-resource-policy')).toBe('cross-origin')
  })

  it('answers 404 with no-store for a missing file', async () => {
    const response = await fetch(`${url}/v1/project-photos/${'cd'.repeat(32)}.webp`)
    expect(response.status).toBe(404)
    expect(response.headers.get('cache-control')).toBe('no-store')
  })

  it('is not served without the version prefix', async () => {
    expect((await fetch(`${url}/project-photos/${FILE}`)).status).toBe(404)
  })
})
