import { describe, expect, it } from 'bun:test'

import { fakeCloud, fakeDaemon, invoke, skillDir, textOf, turn } from './support'

const repoTree = (
  extra: Record<string, { kind: 'file'; text: string } | { kind: 'dir' }> = {},
) => ({
  '/repo/.agents/skills': { kind: 'dir' as const },
  '/repo/.agents/skills/alpha': { kind: 'dir' as const },
  '/repo/.agents/skills/alpha/SKILL.md': {
    kind: 'file' as const,
    text: '---\nname: alpha\ndescription: does alpha\nwhen_to_use: alpha work\n---\n\nrun $1 with $ARGUMENTS',
  },
  '/repo/.agents/skills/alpha/references/one.md': { kind: 'file' as const, text: 'reference one' },
  ...extra,
})

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

const imagePartOf = (outcome: Awaited<ReturnType<typeof invoke>>) =>
  outcome.ok ? outcome.modelParts?.find((part) => part.type === 'image') : undefined

describe('the skill tool', () => {
  it('loads a repo skill with the directory note and the arguments expanded', async () => {
    const { ctx } = fakeDaemon(repoTree())
    const outcome = await invoke({
      ctx,
      cloud: fakeCloud({ entries: [] }),
      name: 'skill',
      input: { name: 'Alpha', arguments: 'one two' },
    })
    expect(textOf(outcome)).toContain(
      'The alpha skill is installed at /repo/.agents/skills/alpha. Every relative path below names a file inside that directory',
    )
    expect(textOf(outcome)).toContain('run one with one two')
  })

  it('loads a built-in with no directory note, because it has no directory on disk', async () => {
    const { ctx } = fakeDaemon({})
    const outcome = await invoke({
      ctx,
      cloud: fakeCloud({ entries: [] }),
      name: 'skill',
      input: { name: 'commit' },
    })
    expect(outcome.ok).toBe(true)
    expect(textOf(outcome)).not.toContain('Every relative path below')
    expect(textOf(outcome)).toContain('git status')
  })

  it('loads a cloud skill with a note that its files come back through path', async () => {
    const { ctx } = fakeDaemon({})
    const cloud = fakeCloud({
      entries: [{ name: 'cloud-one', description: 'does cloud', scope: 'user' }],
      texts: { 'user:cloud-one': '---\nname: cloud-one\n---\n\ncloud body' },
    })
    const outcome = await invoke({ ctx, cloud, name: 'skill', input: { name: 'cloud-one' } })
    expect(textOf(outcome)).toContain('has no directory in this session')
    expect(textOf(outcome)).toContain('cloud body')
  })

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

  it('refuses a skill that sets disable-model-invocation', async () => {
    const { ctx } = fakeDaemon(
      repoTree({
        '/repo/.agents/skills/hidden': { kind: 'dir' },
        '/repo/.agents/skills/hidden/SKILL.md': {
          kind: 'file',
          text: skillDir('hidden', 'body', 'disable-model-invocation: true\n'),
        },
      }),
    )
    const outcome = await invoke({
      ctx,
      cloud: fakeCloud({ entries: [] }),
      name: 'skill',
      input: { name: 'hidden' },
    })
    expect(outcome.ok).toBe(false)
    expect(textOf(outcome)).toContain('disable-model-invocation')
  })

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

  it('sends a built-in picture to the model as an image part', async () => {
    const { ctx } = fakeDaemon({})
    const cloud = fakeCloud({ entries: [] })
    const outcome = await invoke({
      ctx,
      cloud,
      name: 'skill',
      input: { name: 'ui-design', path: 'assets/book-page-195.jpg' },
    })
    expect(outcome.ok).toBe(true)
    const image = imagePartOf(outcome)
    expect(image?.type).toBe('image')
    expect(image?.type === 'image' ? image.mediaType : '').toBe('image/jpeg')
    expect(textOf(outcome)).toContain('assets/book-page-195.jpg — image/jpeg')
  })

  it('sends a cloud picture to the model as an image part and refuses another binary', async () => {
    const { ctx } = fakeDaemon({})
    const cloud = fakeCloud({
      entries: [{ name: 'pic', description: 'd', scope: 'user' }],
      texts: { 'user:pic': '---\nname: pic\n---\n\nbody' },
      binary: {
        'user:pic:assets/logo.png': new Uint8Array(PNG),
        'user:pic:assets/report.pdf': new TextEncoder().encode('%PDF-1.4 binary body'),
      },
    })

    const picture = await invoke({
      ctx,
      cloud,
      name: 'skill',
      input: { name: 'pic', path: 'assets/logo.png' },
    })
    expect(picture.ok).toBe(true)
    expect(imagePartOf(picture)?.type).toBe('image')

    const pdf = await invoke({
      ctx,
      cloud,
      name: 'skill',
      input: { name: 'pic', path: 'assets/report.pdf' },
    })
    expect(pdf.ok).toBe(false)
    expect(textOf(pdf)).toContain('is a PDF file in the pic skill')
    expect(textOf(pdf)).toContain('cannot read it as text or send it as a picture')
  })

  it('never decodes a binary cloud row as text', async () => {
    const { ctx } = fakeDaemon({})
    const cloud = fakeCloud({
      entries: [{ name: 'bin', description: 'd', scope: 'user' }],
      texts: { 'user:bin': '---\nname: bin\n---\n\nbody' },
      binary: { 'user:bin:assets/data.bin': new Uint8Array([0xff, 0xfe, 0x00, 0x01]) },
    })
    const outcome = await invoke({
      ctx,
      cloud,
      name: 'skill',
      input: { name: 'bin', path: 'assets/data.bin' },
    })
    expect(outcome.ok).toBe(false)
    expect(textOf(outcome)).not.toContain('\uFFFD')
    expect(textOf(outcome)).toContain('is a bin binary file in the bin skill (4 B)')
  })

  it('refuses path for a flat repo skill, which would otherwise read a sibling', async () => {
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

  it('names the closest skills for an unknown name', async () => {
    const { ctx } = fakeDaemon(repoTree())
    const outcome = await invoke({
      ctx,
      cloud: fakeCloud({ entries: [] }),
      name: 'skill',
      input: { name: 'alpah' },
    })
    expect(textOf(outcome)).toContain('the closest are alpha')
  })
})

describe('the skills listing', () => {
  it('lists repo, cloud and built-in skills, with the nearest definition winning', async () => {
    const { ctx } = fakeDaemon(
      repoTree({
        '/repo/.agents/skills/commit': { kind: 'dir' },
        '/repo/.agents/skills/commit/SKILL.md': { kind: 'file', text: skillDir('commit', 'x') },
      }),
    )
    const cloud = fakeCloud({
      entries: [
        { name: 'commit', description: 'cloud commit', scope: 'user' },
        { name: 'cloud-only', description: 'only in the cloud', scope: 'project' },
      ],
    })

    const blocks = await turn({ ctx, cloud })
    const listing = blocks.join('\n')
    expect(listing).toContain('Skills available to load:')
    expect(listing).toContain('- commit: does commit')
    expect(listing).not.toContain('cloud commit')
    expect(listing).toContain('- cloud-only: only in the cloud')
    expect(listing).toContain('- atlas:')
  })

  it('hides a cloud skill that sets disable-model-invocation and still refuses it by name', async () => {
    const { ctx } = fakeDaemon({})
    const cloud = fakeCloud({
      entries: [{ name: 'hidden', description: 'row description', scope: 'user' }],
      frontmatter: [
        {
          scope: 'user',
          name: 'hidden',
          text: '---\nname: hidden\ndescription: hidden from the listing\ndisable-model-invocation: true\n---\n\nbody',
        },
      ],
    })

    const listing = (await turn({ ctx, cloud })).join('\n')
    expect(listing).not.toContain('- hidden')
    const outcome = await invoke({ ctx, cloud, name: 'skill', input: { name: 'hidden' } })
    expect(outcome.ok).toBe(false)
    expect(textOf(outcome)).toContain('disable-model-invocation')
  })

  it('lists a cloud skill with its own when_to_use, not the row description alone', async () => {
    const { ctx } = fakeDaemon({})
    const cloud = fakeCloud({
      entries: [{ name: 'cloudy', description: 'row description', scope: 'project' }],
      frontmatter: [
        {
          scope: 'project',
          name: 'cloudy',
          text: '---\nname: cloudy\ndescription: from the file\nwhen_to_use: cloudy work\n---\n\nbody',
        },
      ],
    })

    const listing = (await turn({ ctx, cloud })).join('\n')
    expect(listing).toContain('- cloudy: from the file Use when: cloudy work')
  })

  it('renders no block when there is nothing to list', async () => {
    const { ctx } = fakeDaemon({})
    const cloud = fakeCloud({ entries: [] })
    const blocks = await turn({ ctx, cloud })
    expect(blocks.join('\n')).not.toContain('Skills available to load: alpha')
    expect(blocks.length).toBeLessThanOrEqual(1)
  })
})
