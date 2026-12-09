import { describe, expect, it } from 'bun:test'

import type { AdditionalRepo } from '../../../workspace/additional-repos'
import { contextFor, log } from '../../__tests__/log-fixture'
import { messagesFromEvents } from '../messages-from-events'
import { worktreeBlock } from '../worktree-block'

const LAUNCH = '/atlas/workspaces/atlas'
const TREE = '/atlas/workspaces/atlas/.atlas/worktrees/eng-1'

const API: AdditionalRepo = { path: '/atlas/workspaces/api', repo: 'acme/api', base: 'dev' }
const DOCS: AdditionalRepo = { path: '/atlas/workspaces/docs', repo: 'acme/docs', base: null }

const noteWith = (args: {
  events: ReturnType<typeof log>
  additionalRepos?: readonly AdditionalRepo[]
}): string => {
  const ctx = contextFor({ events: args.events })
  const withMessages = messagesFromEvents()({ system: [], messages: [] }, ctx)
  const assembled = worktreeBlock({
    launchDirectory: LAUNCH,
    additionalRepos: args.additionalRepos,
  })(withMessages, ctx)
  const texts = assembled.messages.flatMap((entry) =>
    entry.message.content.flatMap((part) => (part.type === 'text' ? [part.text] : [])),
  )
  return texts.findLast((text) => text.includes('Project directory:')) ?? ''
}

const said = log([{ type: 'user-said', text: 'hello' }])

describe('telling the model about the additional repositories of the project', () => {
  it('lists each additional repository with its path, name and base branch', () => {
    const note = noteWith({ events: said, additionalRepos: [API, DOCS] })

    expect(note).toContain(`Project directory: ${LAUNCH}.`)
    expect(note).toContain('/atlas/workspaces/api (acme/api, base branch dev)')
    expect(note).toContain('/atlas/workspaces/docs (acme/docs)')
    expect(note).toContain('AGENTS.md')
  })

  it('says nothing about additional repositories when the project has none', () => {
    expect(noteWith({ events: said, additionalRepos: [] })).not.toContain('additional')
    expect(noteWith({ events: said })).not.toContain('additional')
  })

  it('keeps listing them while the session works in a worktree', () => {
    const note = noteWith({
      events: log([
        { type: 'user-said', text: 'hello' },
        { type: 'worktree-entered', path: TREE, branch: 'atlas/eng-1', base: 'origin/main' },
      ]),
      additionalRepos: [API],
    })

    expect(note).toContain(`Project directory: ${TREE}`)
    expect(note).toContain('/atlas/workspaces/api (acme/api, base branch dev)')
  })
})
