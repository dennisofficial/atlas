import { MAX_DATA_VALUE_BYTES } from '@dltech/atlas-artifacts'

import {
  ArtifactDataCorruptError,
  ArtifactDataKeyError,
  ArtifactDataRequestError,
  ArtifactDataValueError,
  listData,
  readData,
  removeData,
  writeData,
} from './data-store'
import { securityHeaders } from './http-headers'
import type { ArtifactBucket } from './route-object'
import { STORAGE_SCRIPT_PATH, storageScriptResponse } from './storage-script'

const STORAGE_ROOT = '/_atlas/storage'

type StorageTarget = { kind: 'list' } | { kind: 'key'; key: string } | { kind: 'script' }

export function storageTargetOf(url: URL): StorageTarget | null {
  if (url.pathname === STORAGE_SCRIPT_PATH) return { kind: 'script' }
  if (url.pathname !== STORAGE_ROOT && url.pathname !== `${STORAGE_ROOT}/`) return null
  const key = url.searchParams.get('key')
  return key === null ? { kind: 'list' } : { kind: 'key', key }
}

const jsonResponse = ({
  status,
  body,
  method,
  allow,
  headers,
}: {
  status: number
  body: unknown
  method: string
  allow?: string
  headers?: Record<string, string>
}): Response =>
  new Response(method === 'HEAD' ? null : JSON.stringify(body), {
    status,
    headers: {
      ...securityHeaders(),
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json; charset=utf-8',
      ...(allow === undefined ? {} : { Allow: allow }),
      ...headers,
    },
  })

export const jsonError = ({
  status,
  error,
  method,
  allow,
  headers,
}: {
  status: number
  error: string
  method: string
  allow?: string
  headers?: Record<string, string>
}): Response =>
  jsonResponse({
    status,
    body: { error },
    method,
    ...(allow === undefined ? {} : { allow }),
    ...(headers === undefined ? {} : { headers }),
  })

const errorResponseOf = ({ error, method }: { error: unknown; method: string }): Response => {
  if (error instanceof ArtifactDataKeyError) {
    return jsonError({ status: 400, error: error.message, method })
  }
  if (error instanceof ArtifactDataRequestError) {
    return jsonError({ status: 400, error: error.message, method })
  }
  if (error instanceof ArtifactDataValueError) {
    return jsonError({ status: 413, error: error.message, method })
  }
  if (error instanceof ArtifactDataCorruptError) {
    return jsonError({ status: 500, error: error.message, method })
  }
  return jsonError({ status: 500, error: 'storage request failed', method })
}

const listResponse = async ({
  request,
  subdomain,
  bucket,
}: {
  request: Request
  subdomain: string
  bucket: ArtifactBucket
}): Promise<Response> => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return jsonError({
      status: 405,
      error: 'method not allowed',
      method: request.method,
      allow: 'GET, HEAD',
    })
  }
  const prefix = new URL(request.url).searchParams.get('prefix')
  const entries = await listData({
    bucket,
    id: subdomain,
    ...(prefix === null ? {} : { prefix }),
  })
  return jsonResponse({ status: 200, body: { entries }, method: request.method })
}

const readResponse = async ({
  request,
  subdomain,
  bucket,
  key,
}: {
  request: Request
  subdomain: string
  bucket: ArtifactBucket
  key: string
}): Promise<Response> => {
  const record = await readData({ bucket, id: subdomain, key })
  if (record === null) {
    return jsonError({ status: 404, error: 'no value for that key', method: request.method })
  }
  return jsonResponse({ status: 200, body: record, method: request.method })
}

const writeResponse = async ({
  request,
  subdomain,
  bucket,
  key,
}: {
  request: Request
  subdomain: string
  bucket: ArtifactBucket
  key: string
}): Promise<Response> => {
  const declared = Number(request.headers.get('content-length') ?? '0')
  if (declared > MAX_DATA_VALUE_BYTES) {
    return jsonError({
      status: 413,
      error: `value exceeds ${MAX_DATA_VALUE_BYTES} bytes`,
      method: request.method,
    })
  }
  const text = await request.text()
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return jsonError({ status: 400, error: 'body must be JSON', method: request.method })
  }
  const entry = await writeData({ bucket, id: subdomain, key, value })
  return jsonResponse({ status: 200, body: entry, method: request.method })
}

const deleteResponse = async ({
  request,
  subdomain,
  bucket,
  key,
}: {
  request: Request
  subdomain: string
  bucket: ArtifactBucket
  key: string
}): Promise<Response> => {
  const deleted = await removeData({ bucket, id: subdomain, key })
  return jsonResponse({ status: 200, body: { deleted }, method: request.method })
}

export async function handleStorageRequest({
  request,
  subdomain,
  bucket,
}: {
  request: Request
  subdomain: string
  bucket: ArtifactBucket
}): Promise<Response | null> {
  const target = storageTargetOf(new URL(request.url))
  if (target === null) return null
  if (target.kind === 'script') return storageScriptResponse({ request })

  try {
    if (target.kind === 'list') {
      return await listResponse({ request, subdomain, bucket })
    }
    if (request.method === 'PUT') {
      return await writeResponse({ request, subdomain, bucket, key: target.key })
    }
    if (request.method === 'DELETE') {
      return await deleteResponse({ request, subdomain, bucket, key: target.key })
    }
    if (request.method === 'GET' || request.method === 'HEAD') {
      return await readResponse({ request, subdomain, bucket, key: target.key })
    }
    return jsonError({
      status: 405,
      error: 'method not allowed',
      method: request.method,
      allow: 'GET, HEAD, PUT, DELETE',
    })
  } catch (error) {
    return errorResponseOf({ error, method: request.method })
  }
}
