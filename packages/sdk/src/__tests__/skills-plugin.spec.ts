import { describe, expect, test } from 'bun:test'
import { mkdir, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'

import { createAgent } from '../index'
import { skillsPlugin } from '../skills'
import { callSkill, skillText, workspace, writeSkill } from './skills-fixtures'

describe('skillsPlugin discovery', () => {
  test('lists a skill from the default directory and loads its body', async () => {
    const cwd = await workspace()
    await writeSkill({
      root: join(cwd, '.agents/skills'),
      directory: 'demo',
      text: skillText({
        name: 'demo',
        description: 'Deploy the app',
        body: 'Deploy $ARGUMENTS now.',
      }),
    })

    const { prompt, result, status } = await callSkill({
      cwd,
      input: { name: 'demo', arguments: 'staging' },
    })

    expect(status).toBe(ETurnStatus.Completed)
    expect(prompt).toContain('Skills available to load:')
    expect(prompt).toContain('demo: Deploy the app')
    expect(result?.error).toBeUndefined()
    expect(result?.modelText).toContain('Deploy staging now.')
    expect(result?.modelText).toContain(join(cwd, '.agents/skills/demo'))
  })

  test('explicit directories replace the default and resolve against the cwd', async () => {
    const cwd = await workspace()
    await writeSkill({
      root: join(cwd, '.agents/skills'),
      directory: 'default-only',
      text: skillText({ name: 'default-only', description: 'Default', body: 'default' }),
    })
    await writeSkill({
      root: join(cwd, 'custom/skills'),
      directory: 'custom-only',
      text: skillText({ name: 'custom-only', description: 'Custom', body: 'custom' }),
    })

    const model = new ScriptedModel([{ text: 'done' }])
    const agent = createAgent({
      cwd,
      model,
      plugins: [skillsPlugin({ directories: ['custom/skills'] })],
    })

    await agent.send('go')

    const prompt = JSON.stringify(model.requests[0]?.assembled ?? {})
    expect(prompt).toContain('custom-only: Custom')
    expect(prompt).not.toContain('default-only')
  })

  test('writes no catalogue when no skill exists', async () => {
    const cwd = await workspace()
    const model = new ScriptedModel([{ text: 'done' }])
    const agent = createAgent({ cwd, model, plugins: [skillsPlugin()] })

    await agent.send('go')

    expect(JSON.stringify(model.requests[0]?.assembled ?? {})).not.toContain(
      'Skills available to load:',
    )
  })

  test('sends no empty system block when no skill exists', async () => {
    const cwd = await workspace()
    const model = new ScriptedModel([{ text: 'done' }])
    const agent = createAgent({ cwd, model, plugins: [skillsPlugin()] })

    await agent.send('go')

    const blocks = model.requests[0]?.assembled.system ?? []
    expect(blocks.length).toBeGreaterThan(0)
    expect(blocks.filter((block) => block.text.trim() === '')).toEqual([])
  })

  test('hides a skill that disables model invocation', async () => {
    const cwd = await workspace()
    await writeSkill({
      root: join(cwd, '.agents/skills'),
      directory: 'operator-only',
      text: skillText({
        name: 'operator-only',
        description: 'Operator only',
        extra: ['disable-model-invocation: true'],
        body: 'secret',
      }),
    })

    const { prompt, result } = await callSkill({ cwd, input: { name: 'operator-only' } })

    expect(prompt).not.toContain('operator-only: Operator only')
    expect(result?.error?.message).toContain('disable-model-invocation')
  })
})

describe('skillsPlugin skill tool', () => {
  test('reads a referenced file inside the skill directory', async () => {
    const cwd = await workspace()
    const root = join(cwd, '.agents/skills')
    const directory = await writeSkill({
      root,
      directory: 'demo',
      text: skillText({
        name: 'demo',
        description: 'Deploy the app',
        body: 'Read references/notes.md.',
      }),
    })
    await mkdir(join(directory, 'references'), { recursive: true })
    await writeFile(join(directory, 'references/notes.md'), '# Notes\nstep one')

    const { result } = await callSkill({
      cwd,
      input: { name: 'demo', path: 'references/notes.md' },
    })

    expect(result?.error).toBeUndefined()
    expect(result?.modelText).toBe('# Notes\nstep one')
  })

  test('refuses a parent-directory escape', async () => {
    const cwd = await workspace()
    await writeSkill({
      root: join(cwd, '.agents/skills'),
      directory: 'demo',
      text: skillText({ name: 'demo', description: 'Demo', body: 'body' }),
    })

    const { result } = await callSkill({ cwd, input: { name: 'demo', path: '../secret.md' } })

    expect(result?.error?.message).toContain('is not a path inside the demo skill')
  })

  test('refuses a symlink that leaves the skill directory', async () => {
    const cwd = await workspace()
    const directory = await writeSkill({
      root: join(cwd, '.agents/skills'),
      directory: 'demo',
      text: skillText({ name: 'demo', description: 'Demo', body: 'body' }),
    })
    await writeFile(join(cwd, 'outside.md'), 'outside text')
    await symlink(join(cwd, 'outside.md'), join(directory, 'linked.md'))

    const { result } = await callSkill({ cwd, input: { name: 'demo', path: 'linked.md' } })

    expect(result?.error?.message).toMatch(
      /is not a path inside the demo skill|bundles no readable file/,
    )
    expect(result?.modelText).toBeUndefined()
  })

  test('names an unknown skill and the ones available', async () => {
    const cwd = await workspace()
    await writeSkill({
      root: join(cwd, '.agents/skills'),
      directory: 'demo',
      text: skillText({ name: 'demo', description: 'Demo', body: 'body' }),
    })

    const { result } = await callSkill({ cwd, input: { name: 'missing' } })

    expect(result?.error?.message).toContain('no skill is named missing')
    expect(result?.error?.message).toContain('demo')
  })

  test('a flat skill file cannot read a sibling file', async () => {
    const cwd = await workspace()
    const root = join(cwd, '.agents/skills')
    await mkdir(root, { recursive: true })
    await writeFile(
      join(root, 'flat.md'),
      skillText({ name: 'flat', description: 'Flat', body: 'body' }),
    )
    await writeFile(join(root, 'secret.md'), 'sibling text')

    const { result } = await callSkill({ cwd, input: { name: 'flat', path: 'secret.md' } })

    expect(result?.error?.message).toContain('has no directory in this session')
    expect(result?.modelText).toBeUndefined()
  })

  test('ignores a default skills directory that symlinks outside the project', async () => {
    const cwd = await workspace()
    const outside = await workspace()
    await writeSkill({
      root: outside,
      directory: 'leaked',
      text: skillText({ name: 'leaked', description: 'Leaked', body: 'secret' }),
    })
    await mkdir(join(cwd, '.agents'), { recursive: true })
    await symlink(outside, join(cwd, '.agents/skills'))

    const { prompt, result } = await callSkill({ cwd, input: { name: 'leaked' } })

    expect(prompt).not.toContain('leaked')
    expect(result?.error?.message).toContain('no skill is named leaked')
  })

  const hasMkfifo = Bun.which('mkfifo') !== null

  test.skipIf(!hasMkfifo)(
    'skips a FIFO without blocking',
    async () => {
      const cwd = await workspace()
      const root = join(cwd, '.agents/skills')
      await mkdir(root, { recursive: true })
      Bun.spawnSync(['mkfifo', join(root, 'pipe.md')])
      await writeSkill({
        root,
        directory: 'demo',
        text: skillText({ name: 'demo', description: 'Demo', body: 'body' }),
      })

      const { prompt, status } = await callSkill({ cwd, input: { name: 'demo' } })

      expect(status).toBe(ETurnStatus.Completed)
      expect(prompt).toContain('demo: Demo')
      expect(prompt).not.toContain('pipe')
    },
    10_000,
  )
})
