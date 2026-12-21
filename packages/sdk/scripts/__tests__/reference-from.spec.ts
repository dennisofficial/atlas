import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterAll, describe, expect, test } from 'bun:test'

import { generateReferenceFrom, sdkEntryFiles } from '../reference'
import type { ReferenceGroupProse } from '../reference-prose-types'

describe('generateReferenceFrom', () => {
  const directory = mkdtempSync(join(tmpdir(), 'sdk-reference-'))
  const fixture = join(directory, 'index.ts')
  const groups: readonly ReferenceGroupProse[] = [
    {
      title: 'Fixture',
      intro: 'A stand-in collection.',
      entries: [
        { name: 'greet', summary: 'Greets one person.' },
        { name: 'Greeting', summary: 'A greeting.' },
      ],
    },
  ]

  const generate = (): string => generateReferenceFrom({ sources: [fixture], groups })

  afterAll(() => {
    rmSync(directory, { recursive: true, force: true })
  })

  test('follows the source it is given', () => {
    writeFileSync(
      fixture,
      [
        '/** Greets one person. */',
        'export function greet(options: { name: string; times?: number }): string {',
        '  return options.name',
        '}',
        '/** A greeting. */',
        'export type Greeting = { text: string; loud?: boolean }',
      ].join('\n'),
    )
    const output = generate()
    expect(output).toContain('function greet(options: { name: string; times?: number; }): string')
    expect(output).toContain('| `options` | `{ name: string; times?: number; }` | yes |')
    expect(output).toContain('| `text` | `string` | yes |')
    expect(output).toContain('A greeting.')
  })

  test('picks up a change in the SDK source, with no edits to the generator', () => {
    writeFileSync(
      fixture,
      [
        'export function greet(options: { name: string; times?: bigint }): string {',
        '  return options.name',
        '}',
        'export type Greeting = { text: string; loud?: boolean }',
      ].join('\n'),
    )
    const output = generate()
    expect(output).toContain('| `options` | `{ name: string; times?: bigint; }` | yes |')
    expect(output).not.toContain('times?: number')
    expect(output).toContain('Greets one person.')
  })

  test('refuses a symbol the source does not export', () => {
    expect(() =>
      generateReferenceFrom({
        sources: [fixture],
        groups: [
          {
            title: 'Fixture',
            intro: 'A stand-in collection.',
            entries: [{ name: 'retiredSymbol', summary: 'Retired.' }],
          },
        ],
      }),
    ).toThrow(/retiredSymbol/)
  })

  test('refuses the same symbol in two groups', () => {
    expect(() =>
      generateReferenceFrom({
        sources: [fixture],
        groups: [
          { title: 'One', intro: 'First.', entries: [{ name: 'greet', summary: 'Greets.' }] },
          { title: 'Two', intro: 'Second.', entries: [{ name: 'greet', summary: 'Greets.' }] },
        ],
      }),
    ).toThrow(/documented twice/)
  })

  test('fails the SDK build when a real export is not documented', () => {
    expect(() =>
      generateReferenceFrom({
        sources: sdkEntryFiles(),
        groups: [
          {
            title: 'Partial',
            intro: 'A collection that misses most of the SDK.',
            entries: [{ name: 'createAgent', summary: 'Creates an agent.' }],
          },
        ],
      }),
    ).toThrow(/not in the reference/)
  }, 30_000)

  test('reads the SDK entry points', () => {
    const files = sdkEntryFiles()
    expect(files.length).toBe(11)
    expect(files[0]?.endsWith('packages/sdk/src/index.ts')).toBe(true)
    expect(files.some((file) => file.endsWith('packages/sdk/src/workflow/index.ts'))).toBe(true)
    expect(files.some((file) => file.endsWith('packages/sdk/src/sandbox/index.ts'))).toBe(true)
  })

  test('documents inherited abstract requirements and the protected abstract member', () => {
    writeFileSync(
      fixture,
      [
        'export abstract class Base {',
        '  abstract readonly name: string',
        '  private secret = 1',
        '  protected helper(): void {}',
        '}',
        '/** A child tool. */',
        'export abstract class Child extends Base {',
        '  protected abstract run(args: { input: string }): Promise<string>',
        '}',
      ].join('\n'),
    )
    const output = generateReferenceFrom({
      sources: [fixture],
      groups: [
        {
          title: 'Fixture',
          intro: 'A stand-in collection.',
          entries: [{ name: 'Child', summary: 'A child tool.' }],
        },
      ],
    })
    expect(output).toContain('| `name` |')
    expect(output).toContain('| `run` | `(args: { input: string; }) => Promise<string>` | yes |')
    expect(output).not.toContain('secret')
    expect(output).not.toContain('helper')
  })
})
