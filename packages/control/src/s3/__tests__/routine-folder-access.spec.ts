import { createHash, createHmac } from 'node:crypto'

import { describe, expect, it } from 'bun:test'

import { routineFolderAccessOf } from '../routine-folder-access'

const settings = {
  endpoint: 'https://account1.r2.cloudflarestorage.com/',
  region: 'auto',
  bucket: 'files',
  accessKeyId: 'parent-key',
  secretAccessKey: 'parent-secret',
}

const access = routineFolderAccessOf({ settings, routineId: 'r1', nowMs: 1_800_000_000_500 })

const jwt = Buffer.from(access.sessionToken, 'base64')
  .toString()
  .replace(/^jwt\//, '')

describe('routineFolderAccessOf', () => {
  it('limits the credential to the folder of one routine for 12 hours', () => {
    const claims: unknown = JSON.parse(Buffer.from(jwt.split('.')[1] ?? '', 'base64url').toString())
    expect(claims).toEqual({
      bucket: 'files',
      scope: 'object-read-write',
      paths: { prefixPaths: ['routine-folders/r1/'], objectPaths: [] },
      sub: 'account1',
      iss: 'parent-key',
      aud: 'account1.r2.cloudflarestorage.com',
      iat: 1_800_000_000,
      exp: 1_800_043_200,
    })
    expect(access.prefix).toBe('routine-folders/r1/')
  })

  it('signs a credential that only reads the folder, for one hour', () => {
    const readOnly = routineFolderAccessOf({
      settings,
      routineId: 'r2',
      nowMs: 1_800_000_000_500,
      readOnly: true,
    })
    const body = Buffer.from(readOnly.sessionToken, 'base64').toString().split('.')[1] ?? ''
    const claims: unknown = JSON.parse(Buffer.from(body, 'base64url').toString())
    expect(claims).toMatchObject({
      scope: 'object-read-only',
      paths: { prefixPaths: ['routine-folders/r2/'], objectPaths: [] },
      iat: 1_800_000_000,
      exp: 1_800_003_600,
    })
  })

  it('signs with the parent secret and never carries it', () => {
    const [head, body, signature] = jwt.split('.')
    const expected = createHmac('sha256', 'parent-secret')
      .update(`${head}.${body}`)
      .digest('base64url')
    expect(signature).toBe(expected)
    expect(access.secretAccessKey).toBe(createHash('sha256').update(jwt).digest('hex'))
    expect(JSON.stringify(access)).not.toContain('parent-secret')
  })
})
