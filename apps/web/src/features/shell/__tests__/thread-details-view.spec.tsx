import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { ESessionStatus } from '@dltech/atlas-core'
import type { RowView } from '../row-status'
import { ThreadDetails } from '../thread-details'
import { threadOf } from './fixtures'

const view = (overrides: Partial<RowView> = {}): RowView => ({
  status: ESessionStatus.Thinking,
  sandboxStatus: undefined,
  branch: 'dennis/fix-card',
  model: 'anthropic/claude-opus-5-5',
  pullRequest: {
    repo: 'trycompai/comp-neo',
    number: 1192,
    url: 'https://github.com/trycompai/comp-neo/pull/1192',
    branch: '',
    state: 'open',
    checksPassed: 40,
    checksFailed: 2,
    current: false,
    via: undefined,
  },
  routineId: undefined,
  lastAssistantSeq: 0,
  readSeq: null,
  ...overrides,
})

const session = threadOf({ id: 'ses-1', title: 'sec comp-neo' })

describe('thread details of a session row', () => {
  it('reads status, model, branch and pull request from the row view', () => {
    const html = renderToStaticMarkup(
      <ThreadDetails thread={session} projectName="comp-neo" states={[]} view={view()} />,
    )
    expect(html).toContain('running')
    expect(html).toContain('anthropic/claude-opus-5-5')
    expect(html).toContain('dennis/fix-card')
    expect(html).toContain('trycompai/comp-neo#1192')
    expect(html).not.toContain('No pull requests')
    expect(html).not.toContain('No branch yet')
    expect(html).not.toContain('Unknown')
  })

  it('reads each teammate from its own row view', () => {
    const mate = threadOf({ id: 'ses-2', title: 'Helper' })
    const html = renderToStaticMarkup(
      <ThreadDetails
        thread={session}
        projectName="comp-neo"
        states={[]}
        view={view({ pullRequest: undefined })}
        teammates={[mate]}
        teammateViews={new Map([['ses-2', view()]])}
      />,
    )
    expect(html).toContain('trycompai/comp-neo#1192')
  })
})
