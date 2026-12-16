import { describe, expect, test } from 'bun:test'
import { createLexicalIndex } from '../lexical'
import { TASKS } from './fixtures'

const index = createLexicalIndex({ entries: TASKS })

const urls = (query: string) => index.search(query).map((entry) => entry.url)

describe('lexical search', () => {
  test('finds a task by a plain-language question', () => {
    expect(urls('how do I connect github')[0]).toBe('/cloud/connect-github')
  })

  test('ignores stopwords and still matches', () => {
    expect(urls('where can I see my project')).toContain('/cloud/projects')
  })

  test('matches a typo through prefix and fuzzy terms', () => {
    expect(urls('creat an agnt')).toContain('/sdk/agents')
  })

  test('matches the start of a word through prefix', () => {
    expect(urls('stream')).toContain('/sdk/streaming')
  })

  test('puts an exact API identifier first', () => {
    expect(urls('createAgent')[0]).toBe('/sdk/agents')
  })

  test('puts an exact package name first', () => {
    expect(urls('@byatlas/agent-sdk')[0]).toBe('/sdk')
  })

  test('returns nothing for an empty query', () => {
    expect(urls('   ')).toEqual([])
  })
})
