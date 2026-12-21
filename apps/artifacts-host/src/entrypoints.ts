import { WorkerEntrypoint } from 'cloudflare:workers'

import type { ArtifactAiCredential, ArtifactAiCredentialRequest } from '@dltech/atlas-artifacts'

import { callArtifactAi } from './ai-credential'
import { listData, readData, removeData, writeData } from './data-store'
import type { ArtifactHostEnv } from './env'
import { createObjectFetcher, createRouteFetcher, type ArtifactBucket } from './route-object'
import { publishToRoom, roomLookupOf } from './realtime-http'
import {
  SERVED_METHODS,
  deploymentNotFound,
  methodNotAllowed,
  staticResponse,
  workerPathRequested,
} from './static-serve'

export type ArtifactStorageProps = { subdomain: string }

export type ArtifactAssetsProps = { subdomain: string; version: number }

export type ArtifactRealtimeProps = { subdomain: string }

export type ArtifactAIProps = { subdomain: string }

const bucketOf = (env: ArtifactHostEnv): ArtifactBucket => {
  const bucket = env.ARTIFACTS
  if (bucket === undefined) throw new Error('artifact bucket is not configured')
  return bucket
}

export class ArtifactStorage extends WorkerEntrypoint<ArtifactHostEnv, ArtifactStorageProps> {
  async list(prefix?: string) {
    return listData({
      bucket: bucketOf(this.env),
      id: this.ctx.props.subdomain,
      ...(prefix === undefined ? {} : { prefix }),
    })
  }

  async get(key: string) {
    const record = await readData({
      bucket: bucketOf(this.env),
      id: this.ctx.props.subdomain,
      key,
    })
    return record === null ? null : record.value
  }

  async set(key: string, value: unknown) {
    return writeData({ bucket: bucketOf(this.env), id: this.ctx.props.subdomain, key, value })
  }

  async delete(key: string) {
    return removeData({ bucket: bucketOf(this.env), id: this.ctx.props.subdomain, key })
  }
}

export class ArtifactRealtime extends WorkerEntrypoint<ArtifactHostEnv, ArtifactRealtimeProps> {
  async publish(room: string, data: unknown): Promise<{ delivered: number }> {
    return publishToRoom({
      roomOf: roomLookupOf(this.env),
      subdomain: this.ctx.props.subdomain,
      room,
      data,
    })
  }
}

const callFor = (args: {
  env: ArtifactHostEnv
  request: ArtifactAiCredentialRequest
}): Promise<ArtifactAiCredential> =>
  callArtifactAi({
    origin: args.env.ATLAS_API_ORIGIN,
    secret: args.env.ARTIFACTS_HOST_SECRET,
    request: args.request,
  })

export class ArtifactAI extends WorkerEntrypoint<ArtifactHostEnv, ArtifactAIProps> {
  async credential(name: string): Promise<ArtifactAiCredential> {
    return await callFor({
      env: this.env,
      request: { action: 'read', subdomain: this.ctx.props.subdomain, name },
    })
  }

  async refresh(credential: ArtifactAiCredential): Promise<ArtifactAiCredential> {
    return await callFor({
      env: this.env,
      request: { action: 'refresh', subdomain: this.ctx.props.subdomain, credential },
    })
  }

  async rotate(credential: ArtifactAiCredential, tried?: string[]): Promise<ArtifactAiCredential> {
    return await callFor({
      env: this.env,
      request: {
        action: 'rotate',
        subdomain: this.ctx.props.subdomain,
        credential,
        ...(tried === undefined ? {} : { tried }),
      },
    })
  }
}

export class ArtifactAssets extends WorkerEntrypoint<ArtifactHostEnv, ArtifactAssetsProps> {
  override async fetch(request: Request): Promise<Response> {
    const { subdomain, version } = this.ctx.props
    if (!SERVED_METHODS.has(request.method)) return methodNotAllowed()
    if (workerPathRequested(new URL(request.url).pathname)) return deploymentNotFound({ request })
    const bucket = bucketOf(this.env)
    const route = await createRouteFetcher(bucket)(subdomain)
    return staticResponse({
      request,
      subdomain,
      version,
      serve: route === null ? { spa: false } : route.serve,
      fetchObject: createObjectFetcher(bucket),
    })
  }
}
