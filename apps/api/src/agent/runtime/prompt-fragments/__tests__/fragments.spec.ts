import { describe, expect, it } from 'bun:test'

import { DelegationFragment } from '../agents'
import { ContextFolderFragment } from '../context-folder'
import { EnvelopeContractFragment } from '../envelope-contract'
import { OutputShapeFragment } from '../output'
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

  it('runs every CI command locally before a push instead of using CI as the test loop', () => {
    const text = new WorkLoopFragment().text().replace(/\n/gu, ' ')
    expect(text).toContain(
      'Before every push, run locally every command that the required CI checks run',
    )
    expect(text).toContain('Use the local CI command of the project')
    expect(text).toContain('It is not your test loop')
  })

  it('does not claim an edit shows the new content of a file', () => {
    expect(new WorkLoopFragment().text()).not.toContain('tells you the new content')
  })
})

describe('GitEtiquetteFragment', () => {
  it('treats a request to change code as approval to publish it', () => {
    const text = new GitEtiquetteFragment().text()
    expect(text).toContain('A request to change code is approval to publish it')
    expect(text).toContain('without asking for separate approval')
    expect(text).toContain('Do not stop with only a local branch')
  })

  it('keeps the pull request a draft until the work is ready', () => {
    const text = new GitEtiquetteFragment().text()
    expect(text).toContain('Keep the pull request a draft')
    expect(text).toContain('or while the work is blocked')
    expect(text).toContain('Mark it ready for review once all three are complete')
    expect(text).toContain('sidebar signal')
  })

  it('drops the old commit and push blockers', () => {
    const text = new GitEtiquetteFragment().text()
    expect(text).not.toContain('Commit only when')
    expect(text).not.toContain('Push only when')
  })

  it('lets an explicit instruction withhold publishing', () => {
    expect(new GitEtiquetteFragment().text()).toContain(
      'An explicit instruction not to commit or publish overrides this default',
    )
  })

  it('keeps a sub-agent inside the publishing scope its brief names', () => {
    const text = new GitEtiquetteFragment().text().replace(/\n/gu, ' ')
    expect(text).toContain('A sub-agent publishes only within the scope its brief names')
    expect(text).toContain(
      'the parent owns the commit, push and pull request unless it delegates them',
    )
  })

  it('keeps named-file staging and the failed-hook path', () => {
    const text = new GitEtiquetteFragment().text()
    expect(text).toContain('Stage only the intended files, by name')
    expect(text).toContain('Do not stage the whole project directory')
    expect(text).toContain('Do not amend the commit or skip the check')
  })
})

describe('DestructiveActionsFragment', () => {
  it('gives a sub-agent a way out when the target is unclear', () => {
    expect(new DestructiveActionsFragment().text()).toContain(
      'a sub-agent leaves the target alone and reports it',
    )
  })
})

describe('OutputShapeFragment', () => {
  it('asks for a mermaid chart when the shape of the data is the point', () => {
    const text = new OutputShapeFragment().text().replace(/\n/gu, ' ')
    expect(text).toContain('Show data as a chart when its shape is the point')
    expect(text).toContain('xychart-beta for bars and lines, pie for shares')
  })

  it('keeps a table for exact values and charts only real numbers', () => {
    const text = new OutputShapeFragment().text().replace(/\n/gu, ' ')
    expect(text).toContain('Use a table when the reader needs the exact values')
    expect(text).toContain('Chart only numbers that you measured or read')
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

  it('makes a brief that ends in a push name the exact proving commands', () => {
    const text = new DelegationFragment().text().replace(/\n/gu, ' ')
    expect(text).toContain('A brief for work that ends in a push names the exact commands')
    expect(text).toContain('Never write "run the touched tests"')
  })
})
