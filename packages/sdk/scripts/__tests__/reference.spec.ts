import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterAll, describe, expect, test } from 'bun:test'

import { generateReferenceFrom, generateReferencePages, sdkEntryFiles } from '../reference'
import { referenceGroups } from '../reference-prose'
import type { ReferenceGroupProse } from '../reference-prose-types'

const pages = generateReferencePages()
const reference = pages.map((page) => page.markdown.trimEnd()).join('\n\n')
const bodies = pages.map((page) => page.markdown.replace(/^# [^\n]+\n\n/, ''))
const cellsOf = (row: string): readonly string[] => row.split(/(?<!\\)\|/).slice(1, -1)

const tables = (markdown: string): readonly string[] =>
  markdown.split('\n\n').filter((block) => block.startsWith('|'))
const headings = (markdown: string): readonly string[] =>
  markdown.split('\n').filter((line) => line.startsWith('### '))

const sectionOf = (name: string): string => {
  const start = reference.indexOf(`### ${name}\n`)
  if (start < 0) throw new Error(`No section for \`${name}\`.`)
  const end = reference.indexOf('\n### ', start + 1)
  return reference.slice(start, end < 0 ? undefined : end)
}

describe('generateReference', () => {
  test('starts at the first section heading and never uses an H1 in the body', () => {
    for (const body of bodies) {
      expect(body.startsWith('## ')).toBe(true)
      expect(body).not.toMatch(/^# /m)
    }
  })

  test('documents every SDK export exactly once', () => {
    const documented = referenceGroups.flatMap((group) => group.entries.map((entry) => entry.name))
    expect(new Set(documented).size).toBe(documented.length)
    const subjects = bodies.flatMap((body) => headings(body)).map((heading) => heading.slice(4))
    expect(subjects).toEqual(documented)
  })

  test('renders the SDK signatures from the compiler, not from prose', () => {
    expect(reference).toContain(
      'function createAgent<T = unknown>(options: CreateAgentOptions<T>): Agent<T>',
    )
    expect(reference).toContain('type ToolApproval =')
    expect(reference).toContain("MaxSteps = 'max-steps'")
    expect(reference).toContain('### createAgent\n\n```ts\nfunction createAgent')
  })

  test('gives every symbol a summary, a fence and a table where one applies', () => {
    for (const section of reference.split('\n### ').slice(1)) {
      const [heading, ...rest] = section.split('\n')
      const body = rest.join('\n')
      expect(heading?.length).toBeGreaterThan(0)
      expect(body).toContain('```ts\n')
      expect(body).toMatch(/```\n\n\S/)
    }
    expect(tables(reference).length).toBeGreaterThan(10)
  })

  test('explains every field, argument, method and enum value', () => {
    const unexplained = tables(reference).flatMap((block) =>
      block.split('\n').filter((row) => !cellsOf(row).at(-1)?.trim()),
    )
    expect(unexplained).toEqual([])
    expect(reference).not.toMatch(/The `\w+` argument\./)
    expect(sectionOf('fileStore')).toMatch(/\| `directory` \| `string` \| yes \| \S/)
  })

  test('keeps named event types compact and prints object fields on separate lines', () => {
    expect(sectionOf('StoredEvent')).toContain('Stamped<EventBody | PluginEventBody>')
    expect(sectionOf('AgentEventOf')).toMatch(/Extract<AgentEvent, \{\s+type: K;?\s+\}>/)
    expect(sectionOf('Agent')).toMatch(/\n +send\(input: SendInput\)/)
  })

  test('leaks no build path, internal module name or TODO', () => {
    expect(reference).not.toMatch(/\/atlas\/|packages\/|@dltech\/|\/home\/|import\(/)
    expect(reference).not.toContain('TODO')
    expect(reference).not.toContain('$ZodTypeInternals')
  })

  test('emits plain Markdown with no MDX-only components', () => {
    expect(reference).not.toMatch(/^<(?:Callout|Steps|PackageInstall|Example)\b/m)
    expect(reference).not.toMatch(/\bimport\s+\w+\s+from\s+['"]\.{1,2}\//)
  })

  test('documents the lifecycle exports and every Agent method', () => {
    for (const name of ['EAgentStatus', 'AgentStatus', 'LifecycleMark', 'RuntimeSnapshot']) {
      expect(headings(reference)).toContain(`### ${name}`)
    }
    for (const method of ['status', 'pause', 'stop', 'resume', 'send', 'interrupt', 'lastText']) {
      expect(reference).toMatch(new RegExp(`^\\| \`${method}\` \\|.*\\| yes \\| \\S`, 'm'))
    }
  })

  test('takes its examples from the typechecked SDK sources, not from prose', () => {
    expect(reference).toContain("const runtime = sqliteRuntime('./review.sqlite')")
    expect(reference).toContain("const state = await runtime.status('review-7')")
    expect(reference).toContain("import { anthropic } from '@ai-sdk/anthropic'")
    expect(reference).toContain('class CountTool extends SchemaTool<typeof countSchema>')
  })

  test('documents factory options and the shared runtime they return', () => {
    const sqlite = sectionOf('sqliteRuntime')
    expect(sqlite).toContain('| `path` | `string` | yes | A database path')
    expect(sqlite).toContain('| `leaseMs` | `number` | no |')
    expect(sqlite).not.toContain('| `target` |')
    expect(sqlite).toContain('Returns `ObservableRuntime`.')
    const runtime = sectionOf('ObservableRuntime')
    expect(runtime).toContain('| `status` | `(threadId: string) => Promise<AgentStatus>` | yes |')
    expect(runtime).toContain('| `claim` | `(threadId: string) => Promise<RuntimeLease>` | yes |')
    expect(runtime).toContain('| `discover` |')
    expect(runtime).toContain('| `readOutput` |')
    const postgres = sectionOf('postgresRuntime')
    expect(postgres).toContain('| `db` | `PostgresPool` | yes |')
    expect(postgres).toContain('| `leaseMs` | `number` | no |')
    expect(postgres).not.toContain('| `options` |')
    expect(postgres).toContain('Returns `ObservableRuntime`.')
  })

  test('expands the adapter options even when they are generic', () => {
    const adapter = sectionOf('asAiSdkAgent')
    expect(adapter).toContain('| `id` | `string \\| undefined` | no |')
    expect(adapter).toContain('| `tools` | `TOOLS \\| undefined` | no |')
  })

  test('expands a plugin’s options to the fields it reads', () => {
    const web = sectionOf('webPlugin')
    expect(web).toContain('| `jinaKey` | `() => string \\| undefined` | yes |')
    expect(web).toContain('| `fetcher` | `typeof fetch \\| undefined` | no |')
  })

  test('documents the abstract members a subclass must supply', () => {
    const schemaTool = sectionOf('SchemaTool')
    expect(schemaTool).toContain(
      '| `run` | `(args: ToolRun<TSchema>) => Promise<ToolOutcome>` | yes |',
    )
    for (const member of ['name', 'description', 'effect', 'inputSchema', 'pathFields']) {
      expect(schemaTool).toMatch(new RegExp(`^\\| \`${member}\` \\|.*\\| yes \\| \\S`, 'm'))
    }
    expect(sectionOf('ToolDefinition')).toContain('| `invoke` |')
  })

  test('names a type documented on another page instead of expanding it again', () => {
    const collect = sectionOf('collectAgentEvents')
    expect(collect).toContain('| `agent` | `Agent<unknown>` | yes | The agent to read. |')
    expect(collect).not.toContain('| `status` |')
  })

  test('escapes pipes inside table cells and keeps every table rectangular', () => {
    for (const block of tables(reference)) {
      const widths = new Set(block.split('\n').map((row) => cellsOf(row).length))
      expect(widths.size).toBe(1)
      for (const row of block.split('\n')) {
        for (const cell of cellsOf(row)) {
          expect(cell.replaceAll('\\|', '').includes('|')).toBe(false)
        }
      }
    }
  })

  test('ends each page at its last line of content', () => {
    for (const page of pages) expect(page.markdown).not.toMatch(/\n$/)
  })

  test('keeps every page a readable size and regenerates deterministically', () => {
    const again = generateReferencePages()
    expect(again).toEqual(pages)
    for (const page of pages) expect(page.markdown.length).toBeLessThan(90_000)
  }, 30_000)
})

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
  })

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
