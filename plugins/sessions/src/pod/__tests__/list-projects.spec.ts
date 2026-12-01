import { describe, expect, it } from 'bun:test'

import { EToolEffect, TAKES_NO_PATHS } from '@dltech/atlas-core'
import type { SessionProject } from '@dltech/atlas-plugin-sdk'

import { sessionsPod } from '..'

import { ATLAS, briefOf, fakeSessions, invoke, rig, textOf } from './sessions-rig'

const compNeo = { projectId: 'proj-2', name: 'comp-neo' }
const dennisEos = { projectId: 'proj-4', name: 'dennis-eos' }

const toolOf = (ctx: Parameters<typeof invoke>[0]['ctx']) =>
  sessionsPod.tools?.(ctx).find((candidate) => candidate.name === 'list_projects')

describe('list_projects', () => {
  it('is a deferred, concurrency-safe, pathless read', () => {
    const { ctx } = rig(fakeSessions().port)
    const tool = toolOf(ctx)
    expect(tool?.effect).toBe(EToolEffect.Read)
    expect((tool as { deferred?: true } | undefined)?.deferred).toBe(true)
    expect(tool?.isConcurrencySafe?.({})).toBe(true)
    expect(tool?.pathFields).toBe(TAKES_NO_PATHS)
  })

  it('refuses a field it does not take', async () => {
    const sessions = fakeSessions()
    const { ctx } = rig(sessions.port)
    const outcome = await invoke({ ctx, name: 'list_projects', input: { allProjects: true } })
    expect(outcome.ok).toBe(false)
    expect(sessions.calls).toEqual([])
  })

  it('lists every owned project with its id, marking this session’s project', async () => {
    const sessions = fakeSessions({ projects: [compNeo, ATLAS, dennisEos] })
    const { ctx } = rig(sessions.port)
    const outcome = await invoke({ ctx, name: 'list_projects', input: {} })
    expect(sessions.calls).toEqual([
      { method: 'list', args: { allProjects: true, includeArchived: false } },
    ])
    expect(outcome.ok && outcome.output).toEqual({
      project: ATLAS,
      projects: [compNeo, ATLAS, dennisEos],
    })
    expect(textOf(outcome)).toBe(
      [
        'The operator’s projects:',
        'proj-2  comp-neo',
        'proj-1  atlas  this project',
        'proj-4  dennis-eos',
        '',
        'Pass a projectId to spawn_session to create a session in that project.',
      ].join('\n'),
    )
  })

  it('lists a project that has no sessions', async () => {
    const briefs = [briefOf({ sessionId: 's0', title: 'here', spawnedBy: null, current: true })]
    const sessions = fakeSessions({ briefs, projects: [ATLAS, dennisEos] })
    const { ctx } = rig(sessions.port)
    const text = textOf(await invoke({ ctx, name: 'list_projects', input: {} }))
    expect(text).toContain('proj-4  dennis-eos')
    expect(text).toContain('proj-1  atlas  this project')
  })

  it('falls back to the id when a project has no name', async () => {
    const unnamed = { projectId: 'proj-3', name: null }
    const { ctx } = rig(fakeSessions({ projects: [unnamed] }).port)
    const text = textOf(await invoke({ ctx, name: 'list_projects', input: {} }))
    expect(text).toContain('\nproj-3\n')
    expect(text).not.toContain('null')
  })

  it('never prints the sessions of the projects it lists', async () => {
    const briefs = [briefOf({ sessionId: 'c1', title: 'the launch plan', project: compNeo })]
    const { ctx } = rig(fakeSessions({ briefs, projects: [ATLAS, compNeo] }).port)
    const outcome = await invoke({ ctx, name: 'list_projects', input: {} })
    expect(textOf(outcome)).not.toContain('c1')
    expect(textOf(outcome)).not.toContain('the launch plan')
    expect(outcome.ok && outcome.output).not.toHaveProperty('sessions')
  })

  it('says so when the operator has no projects', async () => {
    const { ctx } = rig(fakeSessions({ project: null }).port)
    const outcome = await invoke({ ctx, name: 'list_projects', input: {} })
    expect(outcome.ok && outcome.output).toEqual({ project: null, projects: [] })
    expect(textOf(outcome)).toBe('The operator has no projects.')
  })

  it('names a projectId that spawn_session accepts', async () => {
    const sessions = fakeSessions({ projects: [ATLAS, compNeo] })
    const { ctx } = rig(sessions.port)
    const listed = await invoke({ ctx, name: 'list_projects', input: {} })
    const projects = listed.ok ? (listed.output as { projects: SessionProject[] }).projects : []
    const other = projects[1]
    expect(other).toEqual(compNeo)
    const spawned = await invoke({
      ctx,
      name: 'spawn_session',
      input: { brief: 'go', projectId: other?.projectId },
    })
    expect(spawned.ok).toBe(true)
    expect(sessions.calls).toContainEqual({
      method: 'spawn',
      args: { title: undefined, brief: 'go', nested: false, projectId: 'proj-2' },
    })
  })

  it('refuses with the error when the projects cannot be read', async () => {
    const port = {
      ...fakeSessions().port,
      list: async () => {
        throw new Error('the project roster is unreachable')
      },
    }
    const { ctx } = rig(port)
    const outcome = await invoke({ ctx, name: 'list_projects', input: {} })
    expect(outcome.ok).toBe(false)
    expect(textOf(outcome)).toBe('the project roster is unreachable')
  })
})
