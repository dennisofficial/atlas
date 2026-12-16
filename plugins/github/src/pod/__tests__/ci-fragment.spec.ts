import { describe, expect, it } from 'bun:test'

import { CiFeedFragment } from '../ci-fragment'

describe('CiFeedFragment', () => {
  const text = new CiFeedFragment().text()

  it('indexes the subscription capability and points to provider procedures', () => {
    expect(text).toStartWith('- Subscriptions:')
    expect(text).toContain('`subscription` with action `list`')
    expect(text).toContain('references/subscriptions.md')
    expect(text).toContain('`github.workflow-run` for one run')
  })

  it('keeps the trigger, wake rule and CI ownership in the main prompt', () => {
    expect(text).toContain('After opening or pushing to a PR, subscribe to `github.pull-request`')
    expect(text).toContain('end your turn')
    expect(text).toContain('Never poll')
    expect(text).toContain('latest CI notice')
    expect(text).toContain('Never wait on a finished run')
    expect(text).toContain('one fresh `ci` sub-agent')
    expect(text).toContain('reviewed commit, current head and local CI commands')
    expect(text).toContain('replies and publication on this thread')
  })
})
