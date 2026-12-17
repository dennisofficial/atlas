import { describe, expect, test } from 'bun:test'
import { mkdir, symlink, writeFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'

import { ScriptedModel } from '@dltech/atlas-agent/testing'

import { createAgent } from '../index'
import { skillsPlugin } from '../skills'
import type { WorkspaceFiles } from '../workspace-files'
import {
  callSkill,
  isToolResult,
  skillText,
  type ToolResult,
  virtualFilesOf,
  workspace,
  writeSkill,
} from './skills-fixtures'

const hostileListOf = (files: WorkspaceFiles, path: string): WorkspaceFiles => ({
  ...files,
  list: async (directory) =>
    directory === path
      ? [...(await files.list(directory)), '../escape', 'nested/child', '..', '', 'back\\slash']
      : await files.list(directory),
})

describe('skillsPlugin workspace files', () => {
  test('reads a virtual workspace and asks it only for absolute paths', async () => {
    const files = virtualFilesOf({
      '/virtual/.agents/skills/demo/SKILL.md': skillText({
        name: 'demo',
        description: 'Virtual demo',
        body: 'Read references/notes.md.',
      }),
      '/virtual/.agents/skills/demo/references/notes.md': '# Virtual notes',
    })
    const hostile = hostileListOf(files, '/virtual/.agents/skills')
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'skill', input: { name: 'demo' } }] },
      {
        calls: [
          { callId: 'c2', name: 'skill', input: { name: 'demo', path: 'references/notes.md' } },
        ],
      },
      { text: 'done' },
    ])
    const agent = createAgent({
      cwd: '/virtual',
      model,
      plugins: [skillsPlugin({ files: hostile })],
    })
    const results: ToolResult[] = []
    agent.on('event', (event) => {
      if (isToolResult(event.event)) results.push(event.event)
    })

    await agent.send('go')

    expect(JSON.stringify(model.requests[0]?.assembled ?? {})).toContain('demo: Virtual demo')
    expect(results[0]?.modelText).toContain('Read references/notes.md.')
    expect(results[1]?.modelText).toBe('# Virtual notes')
    expect(files.touched.length).toBeGreaterThan(0)
    expect(files.touched.every(isAbsolute)).toBe(true)
    expect(files.touched.some((path) => /escape|nested|back/.test(path))).toBe(false)
  })

  test('refuses a symlink that stays inside the skill directory', async () => {
    const cwd = await workspace()
    const directory = await writeSkill({
      root: join(cwd, '.agents/skills'),
      directory: 'demo',
      text: skillText({ name: 'demo', description: 'Demo', body: 'body' }),
    })
    await writeFile(join(directory, 'notes.md'), '# Notes')
    await symlink(join(directory, 'notes.md'), join(directory, 'linked.md'))

    const { result } = await callSkill({ cwd, input: { name: 'demo', path: 'linked.md' } })

    expect(result?.error?.message).toContain('bundles no readable file')
    expect(result?.modelText).toBeUndefined()
  })

  test('ignores a skill directory that is a symlink inside the skills root', async () => {
    const cwd = await workspace()
    const real = await writeSkill({
      root: join(cwd, 'real'),
      directory: 'demo',
      text: skillText({ name: 'demo', description: 'Demo', body: 'body' }),
    })
    await mkdir(join(cwd, '.agents/skills'), { recursive: true })
    await symlink(real, join(cwd, '.agents/skills/demo'))

    const { prompt, result } = await callSkill({ cwd, input: { name: 'demo' } })

    expect(prompt).not.toContain('demo: Demo')
    expect(result?.error?.message).toContain('no skill is named demo')
  })

  test('keeps an explicit subdirectory inside the project boundary', async () => {
    const cwd = await workspace()
    const outside = await workspace()
    await writeSkill({
      root: outside,
      directory: 'leaked',
      text: skillText({ name: 'leaked', description: 'Leaked', body: 'secret' }),
    })
    await mkdir(join(cwd, 'custom'), { recursive: true })
    await symlink(outside, join(cwd, 'custom/skills'))

    const model = new ScriptedModel([{ text: 'done' }])
    const agent = createAgent({
      cwd,
      model,
      plugins: [skillsPlugin({ directories: ['custom/skills'] })],
    })

    await agent.send('go')

    expect(JSON.stringify(model.requests[0]?.assembled ?? {})).not.toContain('leaked')
  })

  test('trusts an explicit external directory as its own root', async () => {
    const cwd = await workspace()
    const outside = await workspace()
    await writeSkill({
      root: outside,
      directory: 'remote',
      text: skillText({ name: 'remote', description: 'Remote', body: 'remote body' }),
    })

    const model = new ScriptedModel([{ text: 'done' }])
    const agent = createAgent({
      cwd,
      model,
      plugins: [skillsPlugin({ directories: [outside] })],
    })

    await agent.send('go')

    expect(JSON.stringify(model.requests[0]?.assembled ?? {})).toContain('remote: Remote')
  })

  test('keeps two projects apart when one plugin instance is reused', async () => {
    const alpha = await workspace()
    const beta = await workspace()
    await writeSkill({
      root: join(alpha, '.agents/skills'),
      directory: 'alpha-skill',
      text: skillText({ name: 'alpha-skill', description: 'Alpha', body: 'a' }),
    })
    await writeSkill({
      root: join(beta, '.agents/skills'),
      directory: 'beta-skill',
      text: skillText({ name: 'beta-skill', description: 'Beta', body: 'b' }),
    })

    const plugin = skillsPlugin()
    const promptOf = async (cwd: string): Promise<string> => {
      const model = new ScriptedModel([{ text: 'done' }])
      const agent = createAgent({ cwd, model, plugins: [plugin] })
      await agent.send('go')
      return JSON.stringify(model.requests[0]?.assembled ?? {})
    }

    const [alphaPrompt, betaPrompt] = await Promise.all([promptOf(alpha), promptOf(beta)])

    expect(alphaPrompt).toContain('alpha-skill: Alpha')
    expect(alphaPrompt).not.toContain('beta-skill')
    expect(betaPrompt).toContain('beta-skill: Beta')
    expect(betaPrompt).not.toContain('alpha-skill')
  })
})
