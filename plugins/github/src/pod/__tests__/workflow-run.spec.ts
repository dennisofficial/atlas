import { describe, expect, it } from 'bun:test'

import { noCommitError } from '../../core'
import { exec, rig, invoke, NAME, SHA, TIP_MS, tipArgv, tipAnswer } from './workflow-run-rig'

describe('github pod workflow-run subscriptions', () => {
  it('subscribes to a run and leases it by its run id', async () => {
    const { ctx, subscriptions } = rig({})
    const outcome = await invoke({
      ctx,
      name: 'subscription',
      input: { action: 'subscribe', provider: 'github.workflow-run', target: 'o/r#5' },
    })
    expect(outcome.ok).toBe(true)
    expect([...subscriptions.rows.values()]).toMatchObject([
      {
        provider: 'github.workflow-run',
        label: 'o/r#5',
        target: { kind: 'run', repo: 'github.com/o/r', runId: 5 },
      },
    ])
    expect(subscriptions.leases).toEqual([
      { repo: 'github.com/o/r', subject: { kind: 'workflow-run', selector: '#run:5' } },
    ])
  })

  it('subscribes to a selector pinned to the branch tip and leases it with the sha and commit time', async () => {
    const { ctx, subscriptions } = rig({ [NAME]: exec('o/r'), [tipArgv('main')]: tipAnswer() })
    await invoke({
      ctx,
      name: 'subscription',
      input: { action: 'subscribe', provider: 'github.workflow-run', target: 'deploy.yml@main' },
    })
    expect([...subscriptions.rows.values()][0]).toMatchObject({
      target: {
        kind: 'selector',
        repo: 'github.com/o/r',
        workflow: 'deploy.yml',
        branch: 'main',
        sha: SHA,
        committedAt: '2026-11-30T10:00:00.000Z',
      },
      label: 'o/r deploy.yml@main 9f2c1d4',
    })
    expect(subscriptions.leases).toEqual([
      {
        repo: 'github.com/o/r',
        subject: {
          kind: 'workflow-run',
          selector: `#workflow:deploy.yml@main@${SHA}@${TIP_MS}`,
        },
      },
    ])
  })

  it('refuses a selector subscription when the branch tip cannot be read', async () => {
    const { ctx, subscriptions } = rig({ [NAME]: exec('o/r') })
    const outcome = await invoke({
      ctx,
      name: 'subscription',
      input: { action: 'subscribe', provider: 'github.workflow-run', target: 'deploy.yml@main' },
    })
    expect(outcome.ok).toBe(false)
    expect(outcome.ok ? '' : outcome.reason).toContain(
      noCommitError({ repo: 'o/r', branch: 'main' }),
    )
    expect(subscriptions.rows.size).toBe(0)
  })

  it('returns the existing subscription for the same run', async () => {
    const { ctx, subscriptions } = rig({})
    await invoke({
      ctx,
      name: 'subscription',
      input: { action: 'subscribe', provider: 'github.workflow-run', target: 'o/r#5' },
    })
    const again = await invoke({
      ctx,
      name: 'subscription',
      input: {
        action: 'subscribe',
        provider: 'github.workflow-run',
        target: 'https://github.com/o/r/actions/runs/5',
      },
    })
    expect(again.ok && again.modelText).toContain('Already subscribed')
    expect(subscriptions.rows.size).toBe(1)
  })

  it('keeps a pull request and a run that share a number apart', async () => {
    const { ctx, subscriptions } = rig({})
    await invoke({
      ctx,
      name: 'subscription',
      input: { action: 'subscribe', provider: 'github.pull-request', target: 'o/r#5' },
    })
    await invoke({
      ctx,
      name: 'subscription',
      input: { action: 'subscribe', provider: 'github.workflow-run', target: 'o/r#5' },
    })
    expect([...subscriptions.rows.values()].map((row) => row.provider)).toEqual([
      'github.pull-request',
      'github.workflow-run',
    ])
  })

  it('refuses an unknown provider naming both', async () => {
    const { ctx } = rig({})
    const outcome = await invoke({
      ctx,
      name: 'subscription',
      input: { action: 'subscribe', provider: 'slack' },
    })
    expect(outcome.ok).toBe(false)
    expect(outcome.ok ? '' : outcome.reason).toContain('github.pull-request')
    expect(outcome.ok ? '' : outcome.reason).toContain('github.workflow-run')
  })

  it('lists both providers with a target hint each', async () => {
    const { ctx } = rig({})
    await invoke({
      ctx,
      name: 'subscription',
      input: { action: 'subscribe', provider: 'github.workflow-run', target: 'o/r#5' },
    })
    const listed = await invoke({ ctx, name: 'subscription', input: { action: 'list' } })
    const text = listed.ok ? listed.modelText : ''
    expect(text).toContain('github.pull-request')
    expect(text).toContain('github.workflow-run')
    expect(text).toContain('<workflow>@<branch>')
    expect(text).toContain('o/r#5')
  })
})
