import { BadRequestException, Injectable } from '@nestjs/common'
import {
  MAX_DATA_VALUE_BYTES,
  dataKeyOfPath,
  dataPathOf,
  dataPrefixOf,
} from '@dltech/atlas-artifacts'
import type { JsonValue } from '@dltech/atlas-core'
import type {
  ArtifactDataDeleteOutput,
  ArtifactDataEntry,
  ArtifactDataGetOutput,
  ArtifactDataListOutput,
  ArtifactDataSetOutput,
} from '@dltech/atlas-wire'
import type { ArtifactBlobSummary } from './artifact-blob-store'
import { ArtifactBlobStore } from './artifact-blob-store'
import { ownedArtifact } from './artifact-repository'

const entryOf = (args: { blob: ArtifactBlobSummary; key: string }): ArtifactDataEntry => ({
  key: args.key,
  size: args.blob.size,
  updatedAt: args.blob.lastModified,
})

const bodyOf = (value: JsonValue): string => {
  const body = JSON.stringify(value)
  if (body === undefined) throw new BadRequestException('an artifact data value must be JSON')
  return body
}

const addressOf = (args: { subdomain: string; key: string }): string =>
  dataPathOf({ id: args.subdomain, key: args.key })

@Injectable()
export class ArtifactDataService {
  constructor(private readonly blobs: ArtifactBlobStore) {}

  async list(args: {
    userId: string
    subdomain: string
    prefix?: string | undefined
  }): Promise<ArtifactDataListOutput> {
    const artifact = await ownedArtifact(args)
    const listed = await this.blobs.list({ prefix: dataPrefixOf({ id: artifact.subdomain }) })
    const entries: ArtifactDataEntry[] = []
    for (const blob of listed) {
      const key = dataKeyOfPath({ id: artifact.subdomain, path: blob.pathname })
      if (key === null) continue
      if (args.prefix !== undefined && !key.startsWith(args.prefix)) continue
      entries.push(entryOf({ blob, key }))
    }
    return { entries: entries.sort((left, right) => (left.key < right.key ? -1 : 1)) }
  }

  async get(args: {
    userId: string
    subdomain: string
    key: string
  }): Promise<ArtifactDataGetOutput> {
    const artifact = await ownedArtifact(args)
    const pathname = addressOf({ subdomain: artifact.subdomain, key: args.key })
    const stored = await this.blobs.read({ pathname })
    if (stored === null) return { entry: null }
    const blob = await this.blobs.stat({ pathname })
    return {
      entry: {
        key: args.key,
        size: blob?.size ?? stored.length,
        updatedAt: blob?.lastModified ?? new Date(0).toISOString(),
        value: JSON.parse(stored.toString('utf8')),
      },
    }
  }

  async set(args: {
    userId: string
    subdomain: string
    key: string
    value: JsonValue
  }): Promise<ArtifactDataSetOutput> {
    const artifact = await ownedArtifact(args)
    const body = bodyOf(args.value)
    const size = Buffer.byteLength(body)
    if (size > MAX_DATA_VALUE_BYTES) {
      throw new BadRequestException(
        `the value of ${args.key} is ${size} bytes, over the ${MAX_DATA_VALUE_BYTES}-byte limit`,
      )
    }
    const pathname = addressOf({ subdomain: artifact.subdomain, key: args.key })
    await this.blobs.put({ pathname, body, contentType: 'application/json', allowOverwrite: true })
    const blob = await this.blobs.stat({ pathname })
    return {
      entry: {
        key: args.key,
        size,
        updatedAt: blob?.lastModified ?? new Date().toISOString(),
      },
    }
  }

  async delete(args: {
    userId: string
    subdomain: string
    key: string
  }): Promise<ArtifactDataDeleteOutput> {
    const artifact = await ownedArtifact(args)
    const pathname = addressOf({ subdomain: artifact.subdomain, key: args.key })
    if ((await this.blobs.stat({ pathname })) === null) return { deleted: false }
    await this.blobs.delete({ pathname })
    return { deleted: true }
  }
}
