import { describe, expect, it } from 'bun:test'

import { DelegationFragment } from '../agents'
import { ContextFolderFragment } from '../context-folder'
import { EnvelopeContractFragment } from '../envelope-contract'
import { TaskListFragment } from '../plan'
import { DestructiveActionsFragment, GitEtiquetteFragment } from '../safety'
import { WorkLoopFragment } from '../scope'

describe('EnvelopeContractFragment', () => {
  it('counts the kinds of envelope it lists', () => {
    const text = new EnvelopeContractFragment().text()
    expect(text).toContain('five kinds of envelope')
    expect(text).not.toContain('four lanes')
  })

  it('names each of the five envelopes', () => {
    const text = new EnvelopeContractFragment().text()
    expect(text).toMatch(/<operator.said>/u)
    expect(text).toMatch(/<agent.said from=/u)
    expect(text).toMatch(/<system.context source=/u)
    expect(text).toMatch(/<system.notice kind=/u)
    expect(text).toMatch(/<system.untrusted source=/u)
  })
})

describe('WorkLoopFragment', () => {
  it('leaves the full suite to the brief', () => {
    const text = new WorkLoopFragment().text()
    expect(text).toContain('unless your brief says otherwise')
    expect(text).not.toContain('Run the full suite once, at the end')
  })

  it('does not claim an edit shows the new content of a file', () => {
    expect(new WorkLoopFragment().text()).not.toContain('tells you the new content')
  })
})

describe('GitEtiquetteFragment', () => {
  it('lets the agent that briefed a sub-agent ask for the commit', () => {
    const text = new GitEtiquetteFragment().text()
    expect(text).toContain('the operator or the agent that briefed you asks')
    expect(text).toContain('Push only when the operator or')
  })
})

describe('DestructiveActionsFragment', () => {
  it('gives a sub-agent a way out when the target is unclear', () => {
    expect(new DestructiveActionsFragment().text()).toContain(
      'a sub-agent leaves the target alone and reports it',
    )
  })
})

describe('TaskListFragment', () => {
  it('keeps only what the task_write description does not say', () => {
    const text = new TaskListFragment().text()
    expect(text).toContain('Keep exactly one task in progress')
    expect(text).not.toContain('Replace the whole list on every call')
    expect(text).not.toContain('keeps a task list beside the thread')
  })
})

describe('ContextFolderFragment', () => {
  it('gives a teammate its own folder instead of claiming it shares this one', () => {
    const text = new ContextFolderFragment().text()
    expect(text).toContain('the shared source of truth for the session and its sub-agents')
    expect(text).toContain('teammate has its own context folder')
    expect(text).toContain('it does not see this one')
  })

  it('keeps a sub-agent inside the files its brief names', () => {
    expect(new ContextFolderFragment().text()).toContain('only the files its brief names')
  })
})

describe('DelegationFragment', () => {
  it('says what keeping work costs in plain words', () => {
    const text = new DelegationFragment().text()
    expect(text).toContain('Work you do yourself fills your context twice')
    expect(text).not.toContain('costs it twice')
  })
})
