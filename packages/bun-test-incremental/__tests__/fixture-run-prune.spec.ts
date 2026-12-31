import { describe, expect, setDefaultTimeout, test } from 'bun:test'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { recordName } from '../src/record-files'
import { Fixture } from './fixture-support'

setDefaultTimeout(60_000)

const OTHER_PROJECT = '.cache/packages-other/key'

const staleRecord = (minute: number) =>
  recordName({
    test: 'packages/other/a.spec.ts',
    passedAt: new Date(Date.UTC(2026, 9, 20, 0, minute)).toISOString(),
    content: String(minute),
  })

function fixtureWithStaleRecords() {
  const fixture = new Fixture({
    'a.spec.ts': "import { test } from 'bun:test'\ntest('a', () => {})\n",
  })
  fixture.run('1')
  fixture.write(
    Object.fromEntries([1, 2, 3].map((minute) => [`${OTHER_PROJECT}/${staleRecord(minute)}`, ''])),
  )
  return { fixture, stored: () => readdirSync(join(fixture.root, OTHER_PROJECT)).sort() }
}

describe('incremental pass cache pruning', () => {
  test('a run that reuses every spec still drops the stale records of other projects', () => {
    const { fixture, stored } = fixtureWithStaleRecords()
    expect(fixture.run('1').executed).toEqual([])
    expect(stored()).toEqual([staleRecord(2), staleRecord(3)].sort())
    expect(fixture.run('1').reused).toBe(1)
  })

  test('plan deletes nothing', () => {
    const { fixture, stored } = fixtureWithStaleRecords()
    fixture.run('plan')
    expect(stored()).toHaveLength(3)
  })
})
