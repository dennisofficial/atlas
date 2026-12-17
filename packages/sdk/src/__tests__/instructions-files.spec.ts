import { describe, expect, test } from 'bun:test'

import { ScriptedModel } from '@dltech/atlas-agent/testing'

import { createAgent } from '../index'
import { instructionsPlugin } from '../instructions'
import { sentOf, touch, touchTool, virtualWorkspace } from './instructions-fixtures'

describe('instructionsPlugin over a virtual workspace', () => {
  test('finds the Git root through the adapter and reads nothing from disk', async () => {
    const virtual = virtualWorkspace({
      files: {
        '/workspace/.git/HEAD': 'ref: refs/heads/main\n',
        '/workspace/AGENTS.md': 'ROOT_RULES',
        '/workspace/pkg/AGENTS.md': 'PKG_RULES',
        '/workspace/other/AGENTS.md': 'OTHER_RULES',
        '/workspace/pkg/src/x.ts': 'x',
      },
    })

    const model = new ScriptedModel([{ text: 'done' }])
    const agent = createAgent({
      model,
      cwd: '/workspace/pkg/src',
      plugins: [instructionsPlugin({ files: virtual.files })],
    })
    await agent.send('go')

    const sent = sentOf(model.requests[0])
    expect(sent).toContain('ROOT_RULES')
    expect(sent).toContain('PKG_RULES')
    expect(sent).not.toContain('OTHER_RULES')
    expect(virtual.reads.sort()).toEqual(['/workspace/AGENTS.md', '/workspace/pkg/AGENTS.md'])
  })

  test('refuses a symlinked directory even when it stays inside the root', async () => {
    const virtual = virtualWorkspace({
      files: {
        '/workspace/.git/HEAD': 'ref: refs/heads/main\n',
        '/workspace/pkg/AGENTS.md': 'PKG_RULES',
        '/workspace/pkg/real/AGENTS.md': 'REAL_RULES',
        '/workspace/pkg/linked/AGENTS.md': 'LINKED_RULES',
        '/workspace/pkg/linked/x.ts': 'x',
      },
      links: ['/workspace/pkg/linked'],
    })

    const model = new ScriptedModel([touch('a1', 'pkg/linked/x.ts'), { text: 'done' }])
    const agent = createAgent({
      model,
      cwd: '/workspace',
      tools: touchTool,
      plugins: [instructionsPlugin({ files: virtual.files })],
    })
    await agent.send('go')

    expect(sentOf(model.requests[1])).not.toContain('LINKED_RULES')
    expect(virtual.reads).not.toContain('/workspace/pkg/linked/AGENTS.md')
    expect(virtual.reads).toContain('/workspace/pkg/AGENTS.md')
  })

  test('never reads outside an explicit root, for the cwd or a tool path', async () => {
    const virtual = virtualWorkspace({
      files: {
        '/AGENTS.md': 'OUTSIDE_RULES',
        '/workspace/AGENTS.md': 'ROOT_RULES',
        '/workspace/app/AGENTS.md': 'APP_RULES',
        '/workspace/app/secret/x.ts': 'x',
        '/elsewhere/AGENTS.md': 'ELSEWHERE_RULES',
      },
    })

    const model = new ScriptedModel([touch('a1', '../../secret/x.ts'), { text: 'done' }])
    const agent = createAgent({
      model,
      cwd: '/workspace/app',
      tools: touchTool,
      plugins: [instructionsPlugin({ files: virtual.files, root: '/workspace' })],
    })
    await agent.send('go')

    expect(virtual.reads.every((path) => path.startsWith('/workspace'))).toBe(true)
    expect(sentOf(model.requests[1])).not.toContain('OUTSIDE_RULES')
    expect(sentOf(model.requests[1])).toContain('ROOT_RULES')

    const outside = createAgent({
      model: new ScriptedModel([{ text: 'done' }]),
      cwd: '/elsewhere',
      plugins: [instructionsPlugin({ files: virtual.files, root: '/workspace' })],
    })
    await outside.send('go')

    expect(virtual.reads).toEqual([
      '/workspace/AGENTS.md',
      '/workspace/app/AGENTS.md',
      '/workspace/AGENTS.md',
    ])
  })
})
