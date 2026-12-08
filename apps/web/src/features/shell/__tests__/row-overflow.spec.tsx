import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import type { SessionSummary } from '@dltech/atlas-protocol'
import { SidebarProvider } from '@dltech/atlas-ui/components/sidebar'

import { rowOf } from '../session-rows'
import { ThreadRow } from '../shell-thread-row'
import { ThreadActionsContext } from '../thread-actions-context'
import { agoIso } from './fixtures'

const openPullRequest = (checks: { running: number; passed: number; failed: number }) => ({
  repo: 'owner/atlas',
  number: 1811,
  url: 'https://github.com/owner/atlas/pull/1811',
  state: 'open' as const,
  checks,
  mergeable: true,
})

const secondaryLineOf = (overrides: Partial<SessionSummary>): string => {
  const html = renderToStaticMarkup(
    <SidebarProvider>
      <ThreadActionsContext.Provider value={{ onToggleArchive: () => undefined }}>
        <ThreadRow
          session={rowOf({
            sessionId: 'ses-a',
            projectId: 'p1',
            title: 'Support inbox',
            naming: false,
            mainThreadId: 'thr-a',
            model: { ref: 'anthropic/claude-opus-5-5', effort: 'high', fast: false },
            createdAt: agoIso(5),
            updatedAt: agoIso(3),
            archivedAt: null,
            ...overrides,
          })}
          projectName="atlas"
          activeThreadId={null}
        />
      </ThreadActionsContext.Provider>
    </SidebarProvider>,
  )
  const line = /<span data-thread-line="secondary".*?<\/time><\/span>/.exec(html)?.[0]
  if (line === undefined) throw new Error('Missing secondary line')
  return line
}

describe('sidebar row overflow', () => {
  it('drops trailing items that do not fit next to live checks instead of overflowing', () => {
    const line = secondaryLineOf({
      pullRequest: openPullRequest({ running: 19, passed: 27, failed: 1 }),
    })
    expect(line).toContain('data-drops-overflow="true"')
    expect(line).toContain('flex-wrap')
    expect(line).toContain('overflow-hidden')
    expect(line).toContain('#1811')
  })

  it('keeps the time on rows without live checks', () => {
    const branchOnly = secondaryLineOf({ primaryBranch: 'dennis/a-very-long-branch-name' })
    expect(branchOnly).not.toContain('data-drops-overflow')
    expect(branchOnly).not.toContain('flex-wrap')
  })
})
