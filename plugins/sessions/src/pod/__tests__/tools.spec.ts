import { describe, expect, it } from 'bun:test'

import { sessionsPod } from '..'

import { fakeSessions, invoke, promptCtx, rig, textOf } from './sessions-rig'

describe('the sessions pod', () => {
  it('declares its eight tools and a fragment, and denies a child the rename and spawn tools', () => {
    const { ctx } = rig(fakeSessions().port)
    expect(sessionsPod.tools?.(ctx).map((tool) => tool.name)).toEqual([
      'send_message',
      'archive_session',
      'rename_session',
      'spawn_session',
      'spawn_teammate',
      'list_sessions',
      'list_projects',
      'list_teammates',
    ])
    expect(sessionsPod.prompts.map((fragment) => fragment.id)).toEqual(['sessions.peers'])
    expect(sessionsPod.childDeny).toEqual(['rename_session', 'spawn_session', 'spawn_teammate'])
    expect(sessionsPod.childDeny).not.toContain('send_message')
  })

  it('writes with send, archive, rename and spawn and reads with list', () => {
    const { ctx } = rig(fakeSessions().port)
    const effects = (sessionsPod.tools?.(ctx) ?? []).map((tool) => [tool.name, tool.effect])
    expect(effects).toEqual([
      ['send_message', 'write'],
      ['archive_session', 'write'],
      ['rename_session', 'write'],
      ['spawn_session', 'write'],
      ['spawn_teammate', 'write'],
      ['list_sessions', 'read'],
      ['list_projects', 'read'],
      ['list_teammates', 'read'],
    ])
  })

  it('describes every session as the operator’s own, with no lead or peer and no shared pod', () => {
    const { ctx } = rig(fakeSessions().port)
    for (const tool of sessionsPod.tools?.(ctx) ?? []) {
      if (tool.name === 'send_message') continue
      expect(tool.description).not.toContain('peer')
      expect(tool.description).not.toContain('sub-agent')
      expect(tool.description).not.toContain('intoPod')
      expect(tool.description).not.toContain('shares your sandbox')
    }
    const text = sessionsPod.prompts[0]?.text(promptCtx) ?? ''
    expect(text).not.toContain('peer')
    expect(text).toContain('spawn_teammate')
    expect(text).toContain('`spawn_session` for a top-level session')
    expect(text).toContain('own sandbox')
  })

  it('opens the feature line with the teammate bullet, with or without a spawner', () => {
    const plain = sessionsPod.prompts[0]?.text(promptCtx) ?? ''
    expect(plain.startsWith('- Teammates: ')).toBe(true)
    const spawned =
      sessionsPod.prompts[0]?.text({ ...promptCtx, spawner: { sessionId: 's0', title: null } }) ??
      ''
    expect(spawned.startsWith('- Teammates: ')).toBe(true)
  })

  it('names the session that created this one in the fragment', () => {
    const text = sessionsPod.prompts[0]?.text({
      ...promptCtx,
      spawner: { sessionId: 's0', title: 'the parser' },
    })
    expect(text).toContain('s0 (the parser) created this one')
    expect(text).toContain('not its owner')
    expect(text).toContain('Report the outcome to the operator in your own thread')
    expect(text).toContain('only for a requested report, a blocker or an answer')
    expect(text).toContain('directly to teammates by session id')
  })

  it('does not make every spawned session report back', () => {
    const text = sessionsPod.prompts[0]?.text(promptCtx) ?? ''
    expect(text).not.toContain('It reports the URL back')
    expect(text).toContain('Ask for a report in the brief')
  })

  it('says nothing about a creator when this session has no spawner', () => {
    expect(sessionsPod.prompts[0]?.text(promptCtx) ?? '').not.toContain('created this one')
  })
})

describe('spawn_session', () => {
  it('spawns with the brief and names the session and its thread', async () => {
    const sessions = fakeSessions()
    const { ctx } = rig(sessions.port)
    const outcome = await invoke({
      ctx,
      name: 'spawn_session',
      input: { title: 'trace the port', brief: 'read the port and report' },
    })
    expect(sessions.calls).toEqual([
      {
        method: 'spawn',
        args: { title: 'trace the port', brief: 'read the port and report', nested: false },
      },
    ])
    expect(outcome.ok).toBe(true)
    expect(outcome.ok && outcome.output).toEqual({
      sessionId: 'p1',
      mainThreadId: 't1',
    })
    expect(textOf(outcome)).toContain('p1')
    expect(textOf(outcome)).toContain('first message')
  })

  it('spawns into another project when given its id', async () => {
    const sessions = fakeSessions()
    const { ctx } = rig(sessions.port)
    await invoke({ ctx, name: 'spawn_session', input: { brief: 'go', projectId: 'proj-2' } })
    expect(sessions.calls).toEqual([
      {
        method: 'spawn',
        args: { title: undefined, brief: 'go', nested: false, projectId: 'proj-2' },
      },
    ])
  })

  it('spawns without a brief when none is given', async () => {
    const sessions = fakeSessions()
    const { ctx } = rig(sessions.port)
    const outcome = await invoke({ ctx, name: 'spawn_session', input: {} })
    expect(sessions.calls).toEqual([
      { method: 'spawn', args: { title: undefined, brief: undefined, nested: false } },
    ])
    expect(textOf(outcome)).toContain('no brief')
    expect(textOf(outcome)).not.toContain('teammate')
  })

  it('refuses to place a top-level session under the caller', async () => {
    const sessions = fakeSessions()
    const { ctx } = rig(sessions.port)
    const outcome = await invoke({ ctx, name: 'spawn_session', input: { nested: true } })
    expect(outcome.ok).toBe(false)
    expect(sessions.calls).toEqual([])
  })

  it('refuses a field that would place the session on another pod', async () => {
    const sessions = fakeSessions()
    const { ctx } = rig(sessions.port)
    const outcome = await invoke({
      ctx,
      name: 'spawn_session',
      input: { brief: 'pair with me', intoPod: true },
    })
    expect(outcome.ok).toBe(false)
    expect(sessions.calls).toEqual([])
  })
})

describe('spawn_teammate', () => {
  it('spawns a nested session by default and names it as a teammate', async () => {
    const sessions = fakeSessions()
    const { ctx } = rig(sessions.port)
    const outcome = await invoke({
      ctx,
      name: 'spawn_teammate',
      input: { title: 'the parser', brief: 'take the parser and report' },
    })
    expect(sessions.calls).toEqual([
      {
        method: 'spawn',
        args: { title: 'the parser', brief: 'take the parser and report', nested: true },
      },
    ])
    expect(outcome.ok).toBe(true)
    expect(outcome.ok && outcome.output).toEqual({ sessionId: 'p1', mainThreadId: 't1' })
    expect(textOf(outcome)).toContain('teammate')
    expect(textOf(outcome)).toContain('first message')
  })

  it('spawns a teammate without a brief when none is given', async () => {
    const sessions = fakeSessions()
    const { ctx } = rig(sessions.port)
    const outcome = await invoke({ ctx, name: 'spawn_teammate', input: {} })
    expect(sessions.calls).toEqual([
      { method: 'spawn', args: { title: undefined, brief: undefined, nested: true } },
    ])
    expect(textOf(outcome)).toContain('no brief')
  })
})
