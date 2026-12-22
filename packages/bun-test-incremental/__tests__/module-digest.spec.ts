import { describe, expect, test } from 'bun:test'
import { moduleDigest } from '../src/module-digest'

const digest = (path: string, source: string) =>
  moduleDigest({ path, content: Buffer.from(source) })

const SERVICE = (parameterType: string) =>
  [
    "import { Inject, Injectable } from '@nestjs/common'",
    "import { Clock } from './clock'",
    '@Injectable()',
    'export class Service {',
    `  constructor(@Inject(Clock) private readonly clock: ${parameterType}) {}`,
    '}',
  ].join('\n')

describe('moduleDigest', () => {
  test('keeps the digest when an edit changes only types', () => {
    const before =
      'export type View = { label: string }\nexport const tone = (view: View) => view.label'
    const after =
      'export type View = { label?: string | undefined }\nexport const tone = (view: View): string | undefined => view.label'
    expect(digest('view.ts', after)).toBe(digest('view.ts', before))
  })

  test('keeps the digest when an edit changes only comments and layout', () => {
    const before = 'export const limit = 3'
    const after = '/** How many retries. */\nexport const limit =\n  3 // retries\n'
    expect(digest('limit.ts', after)).toBe(digest('limit.ts', before))
  })

  test('keeps the digest of a tsx module when only its prop types change', () => {
    const before = 'export const Badge = (props: { text: string }) => <b>{props.text}</b>'
    const after =
      'export const Badge = (props: { text: string; tone?: string }) => <b>{props.text}</b>'
    expect(digest('badge.tsx', after)).toBe(digest('badge.tsx', before))
  })

  test('changes the digest when the code Bun runs changes', () => {
    expect(digest('limit.ts', 'export const limit = 4')).not.toBe(
      digest('limit.ts', 'export const limit = 3'),
    )
    expect(digest('view.ts', 'export enum ETone { Quiet, Loud }')).not.toBe(
      digest('view.ts', 'export enum ETone { Quiet }'),
    )
  })

  test('changes the digest when a decorated constructor parameter changes type', () => {
    expect(digest('service.ts', SERVICE('Clock'))).not.toBe(digest('service.ts', SERVICE('Timer')))
  })

  test('hashes the bytes of a module that is not a script', () => {
    expect(digest('data.json', '[1, 2]')).not.toBe(digest('data.json', '[1,2]'))
  })

  test('hashes the bytes of a script it cannot parse', () => {
    expect(digest('broken.ts', 'export const = 1')).not.toBe(
      digest('broken.ts', 'export const  = 1'),
    )
  })
})
