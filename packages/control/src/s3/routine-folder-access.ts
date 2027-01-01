import { createHash, createHmac } from 'node:crypto'

import type { FolderAccess } from '@dltech/atlas-protocol'

import type { ChangesS3Settings } from './changes-settings'

export const ROUTINE_FOLDERS_PREFIX = 'routine-folders'

const ACCESS_SECONDS = 12 * 60 * 60
const READ_ONLY_ACCESS_SECONDS = 60 * 60

const partOf = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url')

/**
 * Signs an R2 temporary credential that reaches one routine's folder and nothing else. R2 accepts a
 * session token signed with the parent secret, with the scope `object-read-write` or
 * `object-read-only`: https://developers.cloudflare.com/r2/api/s3/temporary-credentials/#scope
 */
export const routineFolderAccessOf = (args: {
  settings: ChangesS3Settings
  routineId: string
  nowMs: number
  readOnly?: boolean | undefined
}): FolderAccess => {
  const { settings } = args
  const { host } = new URL(settings.endpoint)
  const prefix = `${ROUTINE_FOLDERS_PREFIX}/${args.routineId}/`
  const issuedAt = Math.floor(args.nowMs / 1000)
  const claims = {
    bucket: settings.bucket,
    scope: args.readOnly ? 'object-read-only' : 'object-read-write',
    paths: { prefixPaths: [prefix], objectPaths: [] },
    sub: host.split('.')[0],
    iss: settings.accessKeyId,
    aud: host,
    iat: issuedAt,
    exp: issuedAt + (args.readOnly ? READ_ONLY_ACCESS_SECONDS : ACCESS_SECONDS),
  }
  const unsigned = `${partOf({ alg: 'HS256', typ: 'JWT' })}.${partOf(claims)}`
  const signature = createHmac('sha256', settings.secretAccessKey)
    .update(unsigned)
    .digest('base64url')
  const jwt = `${unsigned}.${signature}`
  return {
    endpoint: settings.endpoint.replace(/\/+$/, ''),
    region: settings.region,
    bucket: settings.bucket,
    prefix,
    accessKeyId: settings.accessKeyId,
    secretAccessKey: createHash('sha256').update(jwt).digest('hex'),
    sessionToken: Buffer.from(`jwt/${jwt}`).toString('base64'),
  }
}
