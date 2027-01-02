import { rm } from 'node:fs/promises'

import type { FolderAccess } from '@dltech/atlas-protocol'
import { AwsClient } from 'aws4fetch'

import { bareEtag, blocksOf, decodedKey, tagOf } from './listing'
import { streamToFile } from './receive'

const LIVE = 'live/'
const SNAPSHOTS = 'snapshots/'
const MODE_HEADER = 'x-amz-meta-mode'
const REQUEST_TIMEOUT_MS = 30_000
const BYTES_PER_TIMEOUT_MS = 500

export type RemoteFile = { etag: string; mode: number; bytes: Uint8Array }

export type ListedFile = { etag: string; size: number }

export type PutCondition = { ifMatch: string } | { ifAbsent: true }

export enum EWrite {
  Done = 'done',
  Refused = 'refused',
}

export class FolderStoreError extends Error {
  constructor(args: { action: string; status: number; detail: string }) {
    super(`${args.action} answered ${args.status}${args.detail === '' ? '' : `: ${args.detail}`}`)
    this.name = 'FolderStoreError'
  }
}

const pathOfKey = (key: string): string => key.split('/').map(encodeURIComponent).join('/')

const DEFAULT_MODE = 0o644

const modeOf = (header: string | null): number => {
  const mode = Number.parseInt(header ?? '', 8)
  return Number.isNaN(mode) ? DEFAULT_MODE : mode & 0o777
}

export class FolderStore {
  private readonly client: AwsClient

  constructor(private readonly access: FolderAccess) {
    this.client = new AwsClient({
      accessKeyId: access.accessKeyId,
      secretAccessKey: access.secretAccessKey,
      sessionToken: access.sessionToken,
      region: access.region,
      service: 's3',
      retries: 0,
    })
  }

  async listLive(): Promise<ReadonlyMap<string, string>> {
    const files = await this.listLiveFiles()
    return new Map([...files].map(([path, file]) => [path, file.etag]))
  }

  async listLiveFiles(signal?: AbortSignal): Promise<ReadonlyMap<string, ListedFile>> {
    const prefix = `${this.access.prefix}${LIVE}`
    const files = new Map<string, ListedFile>()
    for await (const xml of this.pages({ prefix, signal })) {
      for (const block of blocksOf({ xml, tag: 'Contents' })) {
        const key = tagOf({ xml: block, tag: 'Key' })
        const etag = tagOf({ xml: block, tag: 'ETag' })
        const size = tagOf({ xml: block, tag: 'Size' })
        if (key === undefined || etag === undefined || size === undefined) {
          throw new Error('unreadable folder listing')
        }
        files.set(decodedKey(key).slice(prefix.length), {
          etag: bareEtag(etag),
          size: Number(size),
        })
      }
    }
    return files
  }

  async download(args: {
    path: string
    to: string
    size: number
    signal: AbortSignal
  }): Promise<boolean> {
    const response = await this.send({
      method: 'GET',
      key: this.liveKey(args.path),
      expectedBytes: args.size,
      signal: args.signal,
    })
    if (response.status === 404) return false
    await this.assertOk({ response, action: `reading ${args.path}` })
    const mode = modeOf(response.headers.get(MODE_HEADER))
    try {
      const md5 = await streamToFile({ response, to: args.to, mode })
      if (md5 !== bareEtag(response.headers.get('etag') ?? '')) {
        throw new Error(`the download of ${args.path} was damaged`)
      }
    } catch (error) {
      await rm(args.to, { force: true })
      throw error
    }
    return true
  }

  async get(path: string): Promise<RemoteFile | null> {
    const response = await this.send({ method: 'GET', key: this.liveKey(path) })
    if (response.status === 404) return null
    await this.assertOk({ response, action: `reading ${path}` })
    const etag = bareEtag(response.headers.get('etag') ?? '')
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (new Bun.CryptoHasher('md5').update(bytes).digest('hex') !== etag) {
      throw new Error(`the download of ${path} was damaged`)
    }
    return { etag, mode: modeOf(response.headers.get(MODE_HEADER)), bytes }
  }

  async etagOf(path: string): Promise<string | null> {
    const response = await this.send({ method: 'HEAD', key: this.liveKey(path) })
    if (response.status === 404) return null
    await this.assertOk({ response, action: `checking ${path}` })
    return bareEtag(response.headers.get('etag') ?? '')
  }

  async put(args: {
    path: string
    body: Blob
    md5: string
    mode: number
    when: PutCondition
  }): Promise<EWrite> {
    const response = await this.send({
      method: 'PUT',
      key: this.liveKey(args.path),
      body: args.body,
      headers: {
        'content-md5': Buffer.from(args.md5, 'hex').toString('base64'),
        'content-type': 'application/octet-stream',
        [MODE_HEADER]: args.mode.toString(8),
        ...('ifMatch' in args.when
          ? { 'if-match': `"${args.when.ifMatch}"` }
          : { 'if-none-match': '*' }),
      },
    })
    return await this.written({ response, action: `saving ${args.path}` })
  }

  async remove(args: { path: string; ifMatch: string }): Promise<EWrite> {
    const response = await this.send({
      method: 'DELETE',
      key: this.liveKey(args.path),
      headers: { 'if-match': `"${args.ifMatch}"` },
    })
    return await this.written({ response, action: `deleting ${args.path}` })
  }

  async copyToSnapshot(args: { path: string; snapshot: string }): Promise<void> {
    const source = `${this.access.bucket}/${this.liveKey(args.path)}`
    const response = await this.send({
      method: 'PUT',
      key: `${this.access.prefix}${SNAPSHOTS}${args.snapshot}/${args.path}`,
      headers: {
        'x-amz-copy-source': `/${pathOfKey(source)}`,
        'cf-copy-destination-if-none-match': '*',
      },
    })
    if (response.status === 404 || response.status === 412) return
    await this.assertOk({ response, action: `copying ${args.path}` })
  }

  async snapshots(): Promise<readonly string[]> {
    const prefix = `${this.access.prefix}${SNAPSHOTS}`
    const names: string[] = []
    for await (const xml of this.pages({ prefix, delimiter: '/' })) {
      for (const block of blocksOf({ xml, tag: 'CommonPrefixes' })) {
        const key = tagOf({ xml: block, tag: 'Prefix' })
        if (key !== undefined) names.push(decodedKey(key).slice(prefix.length, -1))
      }
    }
    return names.sort()
  }

  async removeSnapshot(snapshot: string): Promise<void> {
    const prefix = `${this.access.prefix}${SNAPSHOTS}${snapshot}/`
    for await (const xml of this.pages({ prefix })) {
      for (const block of blocksOf({ xml, tag: 'Contents' })) {
        const key = tagOf({ xml: block, tag: 'Key' })
        if (key === undefined) continue
        const response = await this.send({ method: 'DELETE', key: decodedKey(key) })
        await this.assertOk({ response, action: `deleting snapshot ${snapshot}` })
      }
    }
  }

  private liveKey(path: string): string {
    return `${this.access.prefix}${LIVE}${path}`
  }

  private async *pages(args: {
    prefix: string
    delimiter?: string | undefined
    signal?: AbortSignal | undefined
  }): AsyncGenerator<string> {
    let token: string | undefined
    do {
      const query = new URLSearchParams({
        'list-type': '2',
        'encoding-type': 'url',
        prefix: args.prefix,
        ...(args.delimiter === undefined ? {} : { delimiter: args.delimiter }),
        ...(token === undefined ? {} : { 'continuation-token': token }),
      })
      const response = await this.send({ method: 'GET', key: '', query, signal: args.signal })
      await this.assertOk({ response, action: 'listing the folder' })
      const xml = await response.text()
      const truncation = tagOf({ xml, tag: 'IsTruncated' })
      if (truncation === undefined || !xml.trimEnd().endsWith('</ListBucketResult>')) {
        throw new Error('a folder listing was cut short')
      }
      yield xml
      const truncated = truncation === 'true'
      token = truncated ? tagOf({ xml, tag: 'NextContinuationToken' }) : undefined
      if (truncated && token === undefined) throw new Error('a folder listing was cut short')
    } while (token !== undefined)
  }

  private async send(args: {
    method: string
    key: string
    query?: URLSearchParams | undefined
    headers?: Record<string, string> | undefined
    body?: Blob | undefined
    expectedBytes?: number | undefined
    signal?: AbortSignal | undefined
  }): Promise<Response> {
    const url = new URL(`${this.access.endpoint}/${this.access.bucket}/${pathOfKey(args.key)}`)
    if (args.query !== undefined) url.search = args.query.toString().replaceAll('+', '%20')
    const signed = await this.client.sign(url.toString(), {
      method: args.method,
      headers: { ...args.headers, 'x-amz-content-sha256': 'UNSIGNED-PAYLOAD' },
    })
    const size = args.expectedBytes ?? args.body?.size ?? 0
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS + size / BYTES_PER_TIMEOUT_MS)
    return await fetch(signed.url, {
      method: args.method,
      headers: signed.headers,
      ...(args.body === undefined ? {} : { body: args.body }),
      signal: args.signal === undefined ? timeout : AbortSignal.any([args.signal, timeout]),
    })
  }

  private async written(args: { response: Response; action: string }): Promise<EWrite> {
    const { response } = args
    if (response.status === 412) return EWrite.Refused
    await this.assertOk(args)
    return EWrite.Done
  }

  private async assertOk(args: { response: Response; action: string }): Promise<void> {
    if (args.response.ok) return
    const text = await args.response.text().catch(() => '')
    throw new FolderStoreError({
      action: args.action,
      status: args.response.status,
      detail: tagOf({ xml: text, tag: 'Code' }) ?? '',
    })
  }
}
