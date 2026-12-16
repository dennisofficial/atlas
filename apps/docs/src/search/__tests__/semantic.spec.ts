import { describe, expect, test } from 'bun:test'
import { buildSemanticIndex } from '../semantic'
import { TASKS } from './fixtures'

describe('semantic search with the bundled model', () => {
  test('finds the billing page from a paraphrase that shares no words', async () => {
    const index = await buildSemanticIndex(TASKS)
    const results = index.search('stop paying every month')
    expect(results.length).toBeGreaterThan(0)
    expect(results.slice(0, 3)).toContain('/cloud/billing')
  }, 60_000)

  test('finds the install page from a paraphrase about dependencies', async () => {
    const index = await buildSemanticIndex(TASKS)
    const results = index.search('add the library to my project')
    expect(results.slice(0, 3)).toContain('/sdk')
  }, 60_000)

  test('still finds a package name', async () => {
    const index = await buildSemanticIndex(TASKS)
    expect(index.search('@byatlas/agent-sdk').slice(0, 3)).toContain('/sdk')
  }, 60_000)

  test('respects the limit', async () => {
    const index = await buildSemanticIndex(TASKS)
    expect(index.search('agent', 2)).toHaveLength(2)
  }, 60_000)

  test('rejects a nonsense query instead of returning neighbours', async () => {
    const index = await buildSemanticIndex(TASKS)
    expect(index.search('xyzzy')).toEqual([])
    expect(index.search('zzzqqq')).toEqual([])
    expect(index.search('qwertyuiop')).toEqual([])
  }, 60_000)

  test('keeps the on-topic hit for a plain-language task', async () => {
    const index = await buildSemanticIndex(TASKS)
    expect(index.search('how do I add tools').slice(0, 2)).toContain('/sdk/tools')
    expect(index.search('cancel my plan').slice(0, 2)).toContain('/cloud/billing')
  }, 60_000)
})
