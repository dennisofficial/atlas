import { describe, expect, setDefaultTimeout, test } from 'bun:test'
import { Fixture } from './fixture-support'

setDefaultTimeout(60_000)

const IMPORTS = '__tests__/imports-view.spec.ts'
const READS = '__tests__/reads-view.spec.ts'
const VIEW = (labelType: string, label: string) =>
  `export type View = { label: ${labelType} }\nexport const view: View = { label: '${label}' }\n`

const typesFixture = () =>
  new Fixture({
    'lib/view.ts': VIEW('string', 'Read'),
    [IMPORTS]: [
      "import { expect, test } from 'bun:test'",
      "import { view } from '../lib/view'",
      "test('label', () => { expect(view.label).toBe('Read') })",
    ].join('\n'),
  })

describe('incremental runs across a type-only edit', () => {
  test('an edit to the types of an imported module keeps the spec cached', () => {
    const fixture = typesFixture()
    expect(fixture.run('1').recorded).toBe(1)
    fixture.write({ 'lib/view.ts': `/** A tool row. */\n${VIEW('string | undefined', 'Read')}` })
    const typed = fixture.run('1')
    expect(typed.executed).toEqual([])
    expect(typed.reused).toBe(1)
    fixture.write({ 'lib/view.ts': VIEW('string | undefined', 'Write') })
    expect(fixture.run('plan').output).toContain('changed: j:lib/view.ts')
    const changed = fixture.run('1')
    expect(changed.executed).toEqual([IMPORTS])
    expect(changed.failed).toEqual([IMPORTS])
  })

  test('a spec that reads a module as text reruns on a type-only edit', () => {
    const fixture = new Fixture({
      'lib/view.ts': VIEW('string', 'Read'),
      [READS]: [
        "import { expect, test } from 'bun:test'",
        "import { readFileSync } from 'node:fs'",
        "import { join } from 'node:path'",
        "test('source', () => {",
        "  expect(readFileSync(join(import.meta.dir, '../lib/view.ts'), 'utf8')).toContain('label: string }')",
        '})',
      ].join('\n'),
    })
    expect(fixture.run('1').recorded).toBe(1)
    fixture.write({ 'lib/view.ts': VIEW('string | undefined', 'Read') })
    const typed = fixture.run('1')
    expect(typed.executed).toEqual([READS])
    expect(typed.failed).toEqual([READS])
  })
})
