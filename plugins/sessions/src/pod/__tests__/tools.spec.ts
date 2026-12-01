import { describe, expect, it } from 'bun:test'

import { SPAWN_FILE_MAX_BYTES } from '@dltech/atlas-core'
import { EMPTY_MESSAGES } from '@dltech/atlas-plugin-sdk'

import { sessionsPod } from '..'

import { CONTEXT_DIRECTORY, fakeSessions, invoke, promptCtx, rig, textOf } from './sessions-rig'

describe('the sessions pod', () => {
  it('declares its seven tools and a fragment, and denies a child the two spawn tools', () => {
    const { ctx } = rig(fakeSessions().port)
    expect(sessionsPod.tools?.(ctx).map((tool) => tool.name)).toEqual([
      'send_message',
      'archive_session',
      'spawn_session',
      'spawn_teammate',
      'list_sessions',
      'list_projects',
      'list_teammates',
    ])
    expect(sessionsPod.prompts.map((fragment) => fragment.id)).toEqual(['sessions.peers'])
    expect(sessionsPod.childDeny).toEqual(['spawn_session', 'spawn_teammate'])
    expect(sessionsPod.childDeny).not.toContain('send_message')
  })

  it('writes with send and spawn and reads with list', () => {
    const { ctx } = rig(fakeSessions().port)
    const effects = (sessionsPod.tools?.(ctx) ?? []).map((tool) => [tool.name, tool.effect])
    expect(effects).toEqual([
      ['send_message', 'write'],
      ['archive_session', 'write'],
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
    expect(text).toContain('provenance')
    expect(text).toContain('own sandbox')
  })

  it('names the session that created this one in the fragment', () => {
    const text = sessionsPod.prompts[0]?.text({
      ...promptCtx,
      spawner: { sessionId: 's0', title: 'the parser' },
    })
    expect(text).toContain('s0 (the parser) created this one')
    expect(text).toContain('not its owner')
    expect(text).toContain('Report the outcome to the operator in your own thread')
    expect(text).toContain('only when the brief asks for a reply')
  })

  it('does not make every spawned session report back', () => {
    const text = sessionsPod.prompts[0]?.text(promptCtx) ?? ''
    expect(text).not.toContain('It reports the URL back')
    expect(text).toContain('reports back only when its brief asks')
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

  it('reports files with no brief as started, not waiting', async () => {
    const sessions = fakeSessions()
    const { ctx } = rig(sessions.port, EMPTY_MESSAGES, {
      [`${CONTEXT_DIRECTORY}/plan.md`]: 'the plan',
    })
    const outcome = await invoke({ ctx, name: 'spawn_session', input: { files: ['plan.md'] } })
    expect(outcome.ok).toBe(true)
    expect(textOf(outcome)).toContain('plan.md')
    expect(textOf(outcome)).toContain('first message')
    expect(textOf(outcome)).not.toContain('waits for a message')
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

  it('reads the attached files under the context folder and spawns with them', async () => {
    const sessions = fakeSessions()
    const { ctx } = rig(sessions.port, EMPTY_MESSAGES, {
      [`${CONTEXT_DIRECTORY}/plan.md`]: 'the plan',
      [`${CONTEXT_DIRECTORY}/sections/03-auth.md`]: 'the auth section',
    })
    const outcome = await invoke({
      ctx,
      name: 'spawn_teammate',
      input: { brief: 'do the work', files: ['plan.md', 'sections/03-auth.md'] },
    })
    expect(sessions.calls).toEqual([
      {
        method: 'spawn',
        args: {
          title: undefined,
          brief: 'do the work',
          nested: true,
          files: [
            { path: 'plan.md', base64: btoa('the plan') },
            { path: 'sections/03-auth.md', base64: btoa('the auth section') },
          ],
        },
      },
    ])
    expect(outcome.ok).toBe(true)
    expect(textOf(outcome)).toContain('plan.md, sections/03-auth.md')
  })

  it('refuses a file path that climbs out of the context folder, and spawns nothing', async () => {
    const sessions = fakeSessions()
    const { ctx } = rig(sessions.port, EMPTY_MESSAGES, {
      '/atlas/home/sessions/s1/x.md': 'the sibling',
    })
    const outcome = await invoke({
      ctx,
      name: 'spawn_teammate',
      input: { brief: 'do the work', files: ['../x.md'] },
    })
    expect(outcome.ok).toBe(false)
    expect(textOf(outcome)).toContain('../x.md')
    expect(sessions.calls).toEqual([])
  })

  it('refuses an absolute file path, and spawns nothing', async () => {
    const sessions = fakeSessions()
    const { ctx } = rig(sessions.port, EMPTY_MESSAGES, { '/etc/hosts': 'local host' })
    const outcome = await invoke({
      ctx,
      name: 'spawn_teammate',
      input: { files: ['/etc/hosts'] },
    })
    expect(outcome.ok).toBe(false)
    expect(textOf(outcome)).toContain('/etc/hosts')
    expect(sessions.calls).toEqual([])
  })

  it('refuses a file it cannot read, and spawns nothing', async () => {
    const sessions = fakeSessions()
    const { ctx } = rig(sessions.port, EMPTY_MESSAGES, {
      [`${CONTEXT_DIRECTORY}/plan.md`]: 'the plan',
    })
    const outcome = await invoke({
      ctx,
      name: 'spawn_teammate',
      input: { files: ['plan.md', 'missing.md'] },
    })
    expect(outcome.ok).toBe(false)
    expect(textOf(outcome)).toContain('could not read missing.md')
    expect(sessions.calls).toEqual([])
  })

  it('refuses files over the size cap, and spawns nothing', async () => {
    const sessions = fakeSessions()
    const { ctx } = rig(sessions.port, EMPTY_MESSAGES, {
      [`${CONTEXT_DIRECTORY}/big.md`]: 'x'.repeat(SPAWN_FILE_MAX_BYTES + 1),
    })
    const outcome = await invoke({
      ctx,
      name: 'spawn_teammate',
      input: { files: ['big.md'] },
    })
    expect(outcome.ok).toBe(false)
    expect(textOf(outcome)).toContain('big.md')
    expect(sessions.calls).toEqual([])
  })

  it('attaches a file behind a linked folder by the content it reads', async () => {
    const sessions = fakeSessions()
    const { ctx } = rig(sessions.port, EMPTY_MESSAGES, {
      [`${CONTEXT_DIRECTORY}/specs/auth.md`]: 'the linked spec',
    })
    const outcome = await invoke({
      ctx,
      name: 'spawn_teammate',
      input: { files: ['specs/auth.md'] },
    })
    expect(outcome.ok).toBe(true)
    expect(sessions.calls[0]?.args).toMatchObject({
      files: [{ path: 'specs/auth.md', base64: btoa('the linked spec') }],
    })
  })

  it('attaches a binary file byte for byte', async () => {
    const sessions = fakeSessions()
    const png = '\u0089PNG\r\n\u001a\n\u0000\u00ff'
    const { ctx } = rig(sessions.port, EMPTY_MESSAGES, {
      [`${CONTEXT_DIRECTORY}/shots/sign-in.png`]: png,
    })
    const outcome = await invoke({
      ctx,
      name: 'spawn_teammate',
      input: { files: ['shots/sign-in.png'] },
    })
    expect(outcome.ok).toBe(true)
    expect(sessions.calls[0]?.args).toMatchObject({
      files: [{ path: 'shots/sign-in.png', base64: btoa(png) }],
    })
  })

  it('reports files with no brief as started, not waiting', async () => {
    const sessions = fakeSessions()
    const { ctx } = rig(sessions.port, EMPTY_MESSAGES, {
      [`${CONTEXT_DIRECTORY}/plan.md`]: 'the plan',
    })
    const outcome = await invoke({ ctx, name: 'spawn_session', input: { files: ['plan.md'] } })
    expect(outcome.ok).toBe(true)
    expect(textOf(outcome)).toContain('plan.md')
    expect(textOf(outcome)).toContain('first message')
    expect(textOf(outcome)).not.toContain('waits for a message')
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

  it('reads the attached files under the context folder and spawns with them', async () => {
    const sessions = fakeSessions()
    const { ctx } = rig(sessions.port, EMPTY_MESSAGES, {
      [`${CONTEXT_DIRECTORY}/plan.md`]: 'the plan',
      [`${CONTEXT_DIRECTORY}/sections/03-auth.md`]: 'the auth section',
    })
    const outcome = await invoke({
      ctx,
      name: 'spawn_teammate',
      input: { brief: 'do the work', files: ['plan.md', 'sections/03-auth.md'] },
    })
    expect(sessions.calls).toEqual([
      {
        method: 'spawn',
        args: {
          title: undefined,
          brief: 'do the work',
          nested: true,
          files: [
            { path: 'plan.md', base64: btoa('the plan') },
            { path: 'sections/03-auth.md', base64: btoa('the auth section') },
          ],
        },
      },
    ])
    expect(outcome.ok).toBe(true)
    expect(textOf(outcome)).toContain('plan.md, sections/03-auth.md')
  })

  it('refuses a file path that climbs out of the context folder, and spawns nothing', async () => {
    const sessions = fakeSessions()
    const { ctx } = rig(sessions.port, EMPTY_MESSAGES, {
      '/atlas/home/sessions/s1/x.md': 'the sibling',
    })
    const outcome = await invoke({
      ctx,
      name: 'spawn_teammate',
      input: { brief: 'do the work', files: ['../x.md'] },
    })
    expect(outcome.ok).toBe(false)
    expect(textOf(outcome)).toContain('../x.md')
    expect(sessions.calls).toEqual([])
  })

  it('refuses an absolute file path, and spawns nothing', async () => {
    const sessions = fakeSessions()
    const { ctx } = rig(sessions.port, EMPTY_MESSAGES, { '/etc/hosts': 'local host' })
    const outcome = await invoke({
      ctx,
      name: 'spawn_teammate',
      input: { files: ['/etc/hosts'] },
    })
    expect(outcome.ok).toBe(false)
    expect(textOf(outcome)).toContain('/etc/hosts')
    expect(sessions.calls).toEqual([])
  })

  it('refuses a file it cannot read, and spawns nothing', async () => {
    const sessions = fakeSessions()
    const { ctx } = rig(sessions.port, EMPTY_MESSAGES, {
      [`${CONTEXT_DIRECTORY}/plan.md`]: 'the plan',
    })
    const outcome = await invoke({
      ctx,
      name: 'spawn_teammate',
      input: { files: ['plan.md', 'missing.md'] },
    })
    expect(outcome.ok).toBe(false)
    expect(textOf(outcome)).toContain('could not read missing.md')
    expect(sessions.calls).toEqual([])
  })

  it('refuses files over the size cap, and spawns nothing', async () => {
    const sessions = fakeSessions()
    const { ctx } = rig(sessions.port, EMPTY_MESSAGES, {
      [`${CONTEXT_DIRECTORY}/big.md`]: 'x'.repeat(SPAWN_FILE_MAX_BYTES + 1),
    })
    const outcome = await invoke({
      ctx,
      name: 'spawn_teammate',
      input: { files: ['big.md'] },
    })
    expect(outcome.ok).toBe(false)
    expect(textOf(outcome)).toContain('big.md')
    expect(sessions.calls).toEqual([])
  })

  it('attaches a file behind a linked folder by the content it reads', async () => {
    const sessions = fakeSessions()
    const { ctx } = rig(sessions.port, EMPTY_MESSAGES, {
      [`${CONTEXT_DIRECTORY}/specs/auth.md`]: 'the linked spec',
    })
    const outcome = await invoke({
      ctx,
      name: 'spawn_teammate',
      input: { files: ['specs/auth.md'] },
    })
    expect(outcome.ok).toBe(true)
    expect(sessions.calls[0]?.args).toMatchObject({
      files: [{ path: 'specs/auth.md', base64: btoa('the linked spec') }],
    })
  })

  it('reports files with no brief as started, not waiting', async () => {
    const sessions = fakeSessions()
    const { ctx } = rig(sessions.port, EMPTY_MESSAGES, {
      [`${CONTEXT_DIRECTORY}/plan.md`]: 'the plan',
    })
    const outcome = await invoke({ ctx, name: 'spawn_teammate', input: { files: ['plan.md'] } })
    expect(outcome.ok).toBe(true)
    expect(textOf(outcome)).toContain('plan.md')
    expect(textOf(outcome)).toContain('first message')
    expect(textOf(outcome)).not.toContain('waits for a message')
  })
})
