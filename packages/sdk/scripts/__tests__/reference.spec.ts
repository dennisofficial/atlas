import { describe, expect, test } from 'bun:test'

import { generateReferencePages } from '../reference'
import { referenceGroups } from '../reference-prose'

import {
  bodies,
  cellsOf,
  headings,
  pages,
  reference,
  sectionOf,
  tables,
} from './reference-fixtures'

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
