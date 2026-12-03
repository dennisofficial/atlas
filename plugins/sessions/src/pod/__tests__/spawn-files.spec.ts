import { describe, expect, it } from 'bun:test'

import { EContentAccess, EPathForm, EPathPresence, SPAWN_FILE_MAX_BYTES } from '@dltech/atlas-core'
import { EMPTY_MESSAGES } from '@dltech/atlas-plugin-sdk'

import { sessionsPod } from '..'

import { CONTEXT_DIRECTORY, fakeSessions, invoke, rig, textOf } from './sessions-rig'

const PLAN = { [`${CONTEXT_DIRECTORY}/plan.md`]: 'the plan' }

describe('the files of a spawn', () => {
  it('asks for absolute paths and declares them absolute', () => {
    const { ctx } = rig(fakeSessions().port)
    for (const name of ['spawn_session', 'spawn_teammate']) {
      const tool = sessionsPod.tools?.(ctx).find((candidate) => candidate.name === name)
      expect(tool?.description).toContain('under $ATLAS_CONTEXT_DIR by absolute path')
      expect(tool?.description).not.toContain('relative')
      expect(tool?.pathFields).toEqual([
        {
          field: 'files',
          presence: EPathPresence.Optional,
          form: EPathForm.Absolute,
          content: EContentAccess.Reads,
        },
      ])
    }
  })

  it('reads the attached files under the context folder and spawns with them', async () => {
    const sessions = fakeSessions()
    const { ctx } = rig(sessions.port, EMPTY_MESSAGES, {
      ...PLAN,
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

  it('attaches a file named by its absolute path in the context folder', async () => {
    for (const name of ['spawn_session', 'spawn_teammate']) {
      const sessions = fakeSessions()
      const { ctx } = rig(sessions.port, EMPTY_MESSAGES, {
        [`${CONTEXT_DIRECTORY}/sections/15-redesign-pages.md`]: 'the redesign',
      })
      const outcome = await invoke({
        ctx,
        name,
        input: { brief: 'go', files: [`${CONTEXT_DIRECTORY}/sections/15-redesign-pages.md`] },
      })
      expect(outcome.ok).toBe(true)
      expect(sessions.calls[0]?.args).toMatchObject({
        files: [{ path: 'sections/15-redesign-pages.md', base64: btoa('the redesign') }],
      })
    }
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

  it('refuses an absolute path outside the context folder, and spawns nothing', async () => {
    const sessions = fakeSessions()
    const { ctx } = rig(sessions.port, EMPTY_MESSAGES, { '/etc/hosts': 'local host' })
    const outcome = await invoke({
      ctx,
      name: 'spawn_teammate',
      input: { files: ['/etc/hosts'] },
    })
    expect(outcome.ok).toBe(false)
    expect(textOf(outcome)).toContain('/etc/hosts')
    expect(textOf(outcome)).toContain(CONTEXT_DIRECTORY)
    expect(sessions.calls).toEqual([])
  })

  it('refuses a file it cannot read, and spawns nothing', async () => {
    const sessions = fakeSessions()
    const { ctx } = rig(sessions.port, EMPTY_MESSAGES, PLAN)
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
    for (const name of ['spawn_session', 'spawn_teammate']) {
      const { ctx } = rig(fakeSessions().port, EMPTY_MESSAGES, PLAN)
      const outcome = await invoke({ ctx, name, input: { files: ['plan.md'] } })
      expect(outcome.ok).toBe(true)
      expect(textOf(outcome)).toContain('plan.md')
      expect(textOf(outcome)).toContain('first message')
      expect(textOf(outcome)).not.toContain('waits for a message')
    }
  })
})
