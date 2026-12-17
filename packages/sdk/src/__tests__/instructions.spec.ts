import { describe, expect, test } from 'bun:test'
import { mkdir, rm, symlink } from 'node:fs/promises'
import { join, relative } from 'node:path'

import { ScriptedModel } from '@dltech/atlas-agent/testing'

import { createAgent, inMemoryStore } from '../index'
import { instructionsPlugin } from '../instructions'
import { fileTools } from '../prebuilt'
import {
  contextEventsOf,
  repoOf,
  sentOf,
  touch,
  touchTool,
  workspace,
  write,
} from './instructions-fixtures'

describe('instructionsPlugin', () => {
  test('loads AGENTS.md from the Git root down to the working directory only', async () => {
    const repo = await repoOf()
    await write(join(repo, 'AGENTS.md'), 'ROOT_RULES')
    await write(join(repo, 'app', 'AGENTS.md'), 'APP_RULES')
    await write(join(repo, 'other', 'AGENTS.md'), 'OTHER_RULES')
    const cwd = join(repo, 'app', 'src')
    await mkdir(cwd, { recursive: true })

    const model = new ScriptedModel([{ text: 'done' }])
    const agent = createAgent({ model, cwd, plugins: [instructionsPlugin()] })
    await agent.send('go')

    const sent = sentOf(model.requests[0])
    expect(sent).toContain('ROOT_RULES')
    expect(sent).toContain('APP_RULES')
    expect(sent).not.toContain('OTHER_RULES')
  })

  test('is opt-in and loads nothing when the plugin is absent', async () => {
    const directory = await workspace()
    await write(join(directory, 'AGENTS.md'), 'UNPLUGGED_RULES')

    const model = new ScriptedModel([{ text: 'done' }])
    const agent = createAgent({ model, cwd: directory })
    await agent.send('go')

    expect(sentOf(model.requests[0])).not.toContain('UNPLUGGED_RULES')
  })

  test('uses the working directory as the root when there is no Git repository', async () => {
    const parent = await workspace()
    await write(join(parent, 'AGENTS.md'), 'PARENT_RULES')
    const cwd = join(parent, 'work')
    await write(join(cwd, 'AGENTS.md'), 'LOCAL_RULES')

    const model = new ScriptedModel([{ text: 'done' }])
    const agent = createAgent({ model, cwd, plugins: [instructionsPlugin()] })
    await agent.send('go')

    const sent = sentOf(model.requests[0])
    expect(sent).toContain('LOCAL_RULES')
    expect(sent).not.toContain('PARENT_RULES')
  })

  test('honours an explicit root relative to the working directory', async () => {
    const repo = await repoOf()
    await write(join(repo, 'AGENTS.md'), 'ROOT_RULES')
    await write(join(repo, 'pkg', 'AGENTS.md'), 'PKG_RULES')
    const cwd = join(repo, 'pkg', 'src')
    await write(join(cwd, 'AGENTS.md'), 'SRC_RULES')

    const model = new ScriptedModel([{ text: 'done' }])
    const agent = createAgent({
      model,
      cwd,
      plugins: [instructionsPlugin({ root: '..' })],
    })
    await agent.send('go')

    const sent = sentOf(model.requests[0])
    expect(sent).toContain('PKG_RULES')
    expect(sent).toContain('SRC_RULES')
    expect(sent).not.toContain('ROOT_RULES')
  })

  test('resolves a relative working directory before reading', async () => {
    const repo = await repoOf()
    await write(join(repo, 'AGENTS.md'), 'ROOT_RULES')
    const cwd = relative(process.cwd(), join(repo, 'app'))
    await mkdir(join(repo, 'app'), { recursive: true })

    const agent = createAgent({
      model: new ScriptedModel([{ text: 'done' }]),
      cwd,
      plugins: [instructionsPlugin()],
    })
    await agent.send('go')

    const keys = contextEventsOf(await agent.history()).map((event) => event.key)
    expect(keys).toEqual([join(repo, 'AGENTS.md')])
  })

  test('loads a nested AGENTS.md only after a tool touches a file beneath it once', async () => {
    const repo = await repoOf()
    await write(join(repo, 'app', 'AGENTS.md'), 'APP_RULES')
    await write(join(repo, 'app', 'features', 'a', 'AGENTS.md'), 'FEATURE_RULES')
    await write(join(repo, 'app', 'features', 'a', 'x.ts'), 'const x = 1\n')
    await write(join(repo, 'app', 'features', 'b', 'AGENTS.md'), 'SIBLING_RULES')
    const cwd = join(repo, 'app')

    const model = new ScriptedModel([
      { calls: [{ callId: 'a1', name: 'read', input: { path: 'features/a/x.ts' } }] },
      { text: 'first' },
      { calls: [{ callId: 'a2', name: 'read', input: { path: 'features/a/x.ts' } }] },
      { text: 'second' },
    ])
    const agent = createAgent({
      model,
      cwd,
      tools: fileTools({ root: cwd }),
      plugins: [instructionsPlugin()],
    })

    await agent.send('go')
    expect(sentOf(model.requests[0])).toContain('APP_RULES')
    expect(sentOf(model.requests[0])).not.toContain('FEATURE_RULES')
    expect(sentOf(model.requests[1])).toContain('FEATURE_RULES')
    expect(sentOf(model.requests[1])).not.toContain('SIBLING_RULES')

    await agent.send('again')
    const nested = contextEventsOf(await agent.history()).filter(
      (event) => event.slot === 'nested-instructions',
    )
    expect(nested).toHaveLength(1)
    expect(nested[0]?.content).toBe('FEATURE_RULES')
  })

  test('does not repeat a nested AGENTS.md after a new agent takes over the thread', async () => {
    const repo = await repoOf()
    await write(join(repo, 'app', 'AGENTS.md'), 'APP_RULES')
    await write(join(repo, 'app', 'features', 'a', 'AGENTS.md'), 'FEATURE_RULES')
    await write(join(repo, 'app', 'features', 'a', 'x.ts'), 'const x = 1\n')
    const cwd = join(repo, 'app')
    const store = inMemoryStore()
    const plugins = [instructionsPlugin()]

    const first = createAgent({
      model: new ScriptedModel([touch('a1', 'features/a/x.ts'), { text: 'one' }]),
      cwd,
      tools: touchTool,
      store,
      plugins,
    })
    await first.send('go')

    const second = createAgent({
      model: new ScriptedModel([touch('a2', 'features/a/x.ts'), { text: 'two' }]),
      cwd,
      tools: touchTool,
      store,
      plugins,
    })
    await second.send('again')

    const nested = contextEventsOf(await second.history()).filter(
      (event) => event.slot === 'nested-instructions',
    )
    expect(nested).toHaveLength(1)
  })

  test('refuses a nested AGENTS.md that symlinks outside the root', async () => {
    const repo = await repoOf()
    const outside = await workspace()
    await write(join(outside, 'AGENTS.md'), 'OUTSIDE_RULES')
    await write(join(repo, 'app', 'linked', 'x.ts'), 'const x = 1\n')
    await symlink(join(outside, 'AGENTS.md'), join(repo, 'app', 'linked', 'AGENTS.md'))
    const cwd = join(repo, 'app')

    const model = new ScriptedModel([
      { calls: [{ callId: 'a1', name: 'read', input: { path: 'linked/x.ts' } }] },
      { text: 'done' },
    ])
    const agent = createAgent({
      model,
      cwd,
      tools: fileTools({ root: cwd }),
      plugins: [instructionsPlugin()],
    })
    await agent.send('go')

    expect(sentOf(model.requests[1])).not.toContain('OUTSIDE_RULES')
  })

  test('refuses a symlink that points inside the root', async () => {
    const repo = await repoOf()
    await write(join(repo, 'app', 'real', 'AGENTS.md'), 'REAL_RULES')
    await write(join(repo, 'app', 'real', 'x.ts'), 'const x = 1\n')
    await symlink(join(repo, 'app', 'real'), join(repo, 'app', 'linked'))
    const cwd = join(repo, 'app')

    const model = new ScriptedModel([touch('a1', 'linked/x.ts'), { text: 'done' }])
    const agent = createAgent({ model, cwd, tools: touchTool, plugins: [instructionsPlugin()] })
    await agent.send('go')

    expect(sentOf(model.requests[1])).not.toContain('REAL_RULES')
  })

  test('retires the block when a previously loaded AGENTS.md disappears', async () => {
    const repo = await repoOf()
    await write(join(repo, 'AGENTS.md'), 'ROOT_RULES')
    const cwd = join(repo, 'app')
    await mkdir(cwd, { recursive: true })

    const model = new ScriptedModel([{ text: 'first' }, { text: 'second' }])
    const agent = createAgent({ model, cwd, plugins: [instructionsPlugin()] })
    await agent.send('go')
    expect(sentOf(model.requests[0])).toContain('ROOT_RULES')

    await rm(join(repo, 'AGENTS.md'))
    await agent.send('again')

    expect(sentOf(model.requests[1])).toContain('no longer applies')
    const retired = contextEventsOf(await agent.history()).filter(
      (event) => event.slot === 'instructions' && event.content === '',
    )
    expect(retired).toHaveLength(1)
  })

  test('retires the block when a previously loaded AGENTS.md is emptied', async () => {
    const repo = await repoOf()
    await write(join(repo, 'AGENTS.md'), 'ROOT_RULES')
    const cwd = join(repo, 'app')
    await mkdir(cwd, { recursive: true })

    const model = new ScriptedModel([{ text: 'first' }, { text: 'second' }])
    const agent = createAgent({ model, cwd, plugins: [instructionsPlugin()] })
    await agent.send('go')
    await write(join(repo, 'AGENTS.md'), '   \n')
    await agent.send('again')

    expect(sentOf(model.requests[1])).toContain('no longer applies')
  })
})
