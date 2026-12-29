import { describe, expect, it } from 'bun:test'

import { repoTree } from './skill-fixtures'
import { fakeCloud, fakeDaemon, invoke, textOf } from './support'

describe('the skill tool reading a bundled file', () => {
  it('returns one bundled file by path for a repo skill and for a cloud skill', async () => {
    const { ctx } = fakeDaemon(repoTree())
    const repo = await invoke({
      ctx,
      cloud: fakeCloud({ entries: [] }),
      name: 'skill',
      input: { name: 'alpha', path: 'references/one.md' },
    })
    expect(textOf(repo)).toBe('reference one')

    const cloud = fakeCloud({
      entries: [{ name: 'c', description: 'd', scope: 'project' }],
      texts: { 'project:c:refs/a.md': 'cloud file' },
    })
    const fromCloud = await invoke({
      ctx: fakeDaemon({}).ctx,
      cloud,
      name: 'skill',
      input: { name: 'c', path: 'refs/a.md' },
    })
    expect(textOf(fromCloud)).toBe('cloud file')
  })

  it('reads a file two levels deep on every origin', async () => {
    const { ctx } = fakeDaemon(
      repoTree({
        '/repo/.agents/skills/alpha/references/deep/notes/two.md': {
          kind: 'file',
          text: 'two levels',
        },
      }),
    )
    const repo = await invoke({
      ctx,
      cloud: fakeCloud({ entries: [] }),
      name: 'skill',
      input: { name: 'alpha', path: 'references/deep/notes/two.md' },
    })
    expect(textOf(repo)).toBe('two levels')

    const builtIn = await invoke({
      ctx: fakeDaemon({}).ctx,
      cloud: fakeCloud({ entries: [] }),
      name: 'skill',
      input: { name: 'video', path: 'assets/promo/plan.py' },
    })
    expect(builtIn.ok).toBe(true)
    expect(textOf(builtIn)).toContain('def frame_box')

    const cloud = fakeCloud({
      entries: [{ name: 'deep', description: 'd', scope: 'user' }],
      texts: { 'user:deep:references/a/b/three.md': 'three levels' },
    })
    const fromCloud = await invoke({
      ctx: fakeDaemon({}).ctx,
      cloud,
      name: 'skill',
      input: { name: 'deep', path: 'references/a/b/three.md' },
    })
    expect(textOf(fromCloud)).toBe('three levels')
  })

  it('resolves a link that climbs with .. but refuses one that leaves the skill root', async () => {
    const { ctx } = fakeDaemon(repoTree())
    const up = await invoke({
      ctx,
      cloud: fakeCloud({ entries: [] }),
      name: 'skill',
      input: { name: 'alpha', path: 'references/../references/one.md' },
    })
    expect(textOf(up)).toBe('reference one')

    const escaped = await invoke({
      ctx,
      cloud: fakeCloud({ entries: [] }),
      name: 'skill',
      input: { name: 'alpha', path: '../beta/SKILL.md' },
    })
    expect(textOf(escaped)).toContain('is not a path inside the alpha skill')

    const builtIn = await invoke({
      ctx: fakeDaemon({}).ctx,
      cloud: fakeCloud({ entries: [] }),
      name: 'skill',
      input: { name: 'ui-design', path: 'references/../assets/book-outline.json' },
    })
    expect(textOf(builtIn)).toContain('Starting from Scratch')
  })

  it('refuses a path that is not there', async () => {
    const { ctx } = fakeDaemon(repoTree())
    const missing = await invoke({
      ctx,
      cloud: fakeCloud({ entries: [] }),
      name: 'skill',
      input: { name: 'alpha', path: 'missing.md' },
    })
    expect(textOf(missing)).toContain('bundles no readable file')
  })

  it('reads an empty file as empty and a blank first window as paged', async () => {
    const { ctx } = fakeDaemon(
      repoTree({
        '/repo/.agents/skills/alpha/references/empty.md': { kind: 'file', text: '' },
        '/repo/.agents/skills/alpha/references/blank.md': { kind: 'file', text: '\nimportant' },
      }),
    )
    const cloud = fakeCloud({ entries: [] })
    const empty = await invoke({
      ctx,
      cloud,
      name: 'skill',
      input: { name: 'alpha', path: 'references/empty.md' },
    })
    expect(textOf(empty)).toContain('exists in the alpha skill but is empty')

    const blank = await invoke({
      ctx,
      cloud,
      name: 'skill',
      input: { name: 'alpha', path: 'references/blank.md', limit: 1 },
    })
    expect(blank.ok).toBe(true)
    expect(textOf(blank)).not.toContain('is empty')
    expect(textOf(blank)).toContain('Stopped after 1 of 2 lines')
    expect(textOf(blank)).toContain('offset 2')
    expect(blank.ok ? blank.output : null).toMatchObject({ truncated: true, nextLine: 2 })
  })
})

describe('the skill tool indexing what a skill bundles', () => {
  it("reads one of a built-in bundle's reference files through the tool", async () => {
    const { ctx } = fakeDaemon({})
    const cloud = fakeCloud({ entries: [] })
    const loaded = await invoke({ ctx, cloud, name: 'skill', input: { name: 'atlas' } })
    expect(textOf(loaded)).toContain('Read a file it bundles by calling this tool again with path')

    const reference = await invoke({
      ctx,
      cloud,
      name: 'skill',
      input: { name: 'atlas', path: 'references/services.md' },
    })
    expect(reference.ok).toBe(true)
    expect(textOf(reference)).toContain('services.yaml')
  })

  it('indexes the files a built-in bundles, with their kind and size', async () => {
    const { ctx } = fakeDaemon({})
    const entry = textOf(
      await invoke({
        ctx,
        cloud: fakeCloud({ entries: [] }),
        name: 'skill',
        input: { name: 'atlas' },
      }),
    )
    expect(entry).toContain('It bundles these files')
    expect(entry).toContain('- references/services.md (text,')
  })

  it('keeps the ui-design asset list bounded and collapses the page scans', async () => {
    const { ctx } = fakeDaemon({})
    const entry = textOf(
      await invoke({
        ctx,
        cloud: fakeCloud({ entries: [] }),
        name: 'skill',
        input: { name: 'ui-design' },
      }),
    )
    expect(entry).toContain('assets/book-page-001.jpg … book-page-')
    expect(entry).toMatch(/\(\d+ images, [\d.]+ MB total\)/)
    expect(entry).toContain('assets/coverage/book.json (text,')
    expect(entry.length).toBeLessThan(40_000)
  })

  it('indexes a cloud skill from its rows, without the entry file', async () => {
    const { ctx } = fakeDaemon({})
    const cloud = fakeCloud({
      entries: [{ name: 'c', description: 'd', scope: 'user' }],
      texts: {
        'user:c': '---\nname: c\n---\n\nbody',
        'user:c:references/a.md': 'a',
      },
    })
    const entry = textOf(await invoke({ ctx, cloud, name: 'skill', input: { name: 'c' } }))
    expect(entry).toContain('- references/a.md (text, 1 B)')
    expect(entry).not.toContain('- SKILL.md')
  })

  it('indexes and serves the feature guides of the atlas skill', async () => {
    const { ctx } = fakeDaemon({})
    const cloud = fakeCloud({ entries: [] })
    const entry = textOf(await invoke({ ctx, cloud, name: 'skill', input: { name: 'atlas' } }))

    for (const page of [
      { path: 'references/artifacts.md', text: 'window.atlas.storage' },
      { path: 'references/subscriptions.md', text: 'github.pull-request' },
      { path: 'references/agents.md', text: 'agent_spawn' },
      { path: 'references/routines.md', text: '"once": true' },
      { path: 'references/memory.md', text: 'Related: project/release-rule' },
    ]) {
      expect(entry).toContain(`\`${page.path}\``)
      const outcome = await invoke({
        ctx,
        cloud,
        name: 'skill',
        input: { name: 'atlas', path: page.path },
      })
      expect(outcome.ok).toBe(true)
      expect(textOf(outcome)).toContain(page.text)
    }
  })
})

describe('the skill tool refusing path for a flat repo skill', () => {
  it('refuses path for a flat sibling file skill', async () => {
    const { ctx } = fakeDaemon(
      repoTree({
        '/repo/.agents/skills/solo.md': {
          kind: 'file',
          text: '---\nname: solo\ndescription: one file\n---\n\nsolo body',
        },
        '/repo/.agents/skills/notes.md': { kind: 'file', text: 'a sibling skill' },
      }),
    )
    const outcome = await invoke({
      ctx,
      cloud: fakeCloud({ entries: [] }),
      name: 'skill',
      input: { name: 'solo', path: 'notes.md' },
    })
    expect(outcome.ok).toBe(false)
    expect(textOf(outcome)).toContain('single file rather than a directory')
  })

  it('refuses path for a root-level SKILL.md, which would otherwise read a sibling', async () => {
    const { ctx } = fakeDaemon(
      repoTree({
        '/repo/.agents/skills/SKILL.md': {
          kind: 'file',
          text: '---\nname: flat\ndescription: the root entry\n---\n\nflat body',
        },
        '/repo/.agents/skills/notes.md': { kind: 'file', text: 'a sibling skill' },
      }),
    )
    const outcome = await invoke({
      ctx,
      cloud: fakeCloud({ entries: [] }),
      name: 'skill',
      input: { name: 'flat', path: 'notes.md' },
    })
    expect(outcome.ok).toBe(false)
    expect(textOf(outcome)).toContain('single file rather than a directory')
  })
})

describe('the skill tool paging a long text file', () => {
  it('bounds a long text file and names the offset to continue from', async () => {
    const long = Array.from({ length: 3_000 }, (_one, index) => `line ${index + 1}`).join('\n')
    const { ctx } = fakeDaemon(
      repoTree({
        '/repo/.agents/skills/alpha/references/long.md': { kind: 'file', text: long },
      }),
    )
    const outcome = await invoke({
      ctx,
      cloud: fakeCloud({ entries: [] }),
      name: 'skill',
      input: { name: 'alpha', path: 'references/long.md' },
    })
    expect(textOf(outcome)).toContain('Stopped after 2000 of 3000 lines')
    expect(textOf(outcome)).toContain('offset 2001')

    const next = await invoke({
      ctx,
      cloud: fakeCloud({ entries: [] }),
      name: 'skill',
      input: { name: 'alpha', path: 'references/long.md', offset: 2999 },
    })
    expect(textOf(next)).toBe('line 2999\nline 3000')
  })
})
