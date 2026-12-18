import { describe, expect, it } from 'bun:test'

import { repoTree } from './skill-fixtures'
import { fakeCloud, fakeDaemon, invoke, skillDir, textOf, turn } from './support'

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
