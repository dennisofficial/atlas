import { describe, expect, it } from 'bun:test'

import { artifactsRootOf } from '..'
import { fakeArtifacts } from './fake-artifacts'
import { invoke, rig, textOf, writeFile } from './support'

const FOLDER = '/atlas/workspaces/artifacts/demo'

const decoded = (bytes: Uint8Array | undefined): string =>
  bytes === undefined ? '' : new TextDecoder().decode(bytes)

const createRig = (options: Parameters<typeof rig>[0] = {}) => rig({ ...options })

describe('the artifacts root', () => {
  it('uses the workspaces folder for a cloud project and the home folder elsewhere', () => {
    expect(
      artifactsRootOf({ projectDirectory: '/atlas/workspaces/repo', homeDirectory: '/atlas/home' }),
    ).toBe('/atlas/workspaces/artifacts')
    expect(artifactsRootOf({ projectDirectory: '/work/repo', homeDirectory: '/home/atlas' })).toBe(
      '/home/atlas/artifacts',
    )
  })
})

describe('artifact_create', () => {
  it('makes the folder, writes a starter page and publishes it', async () => {
    const harness = createRig()

    const outcome = await invoke({ rig: harness, name: 'artifact_create', input: { name: 'demo' } })

    expect(outcome.ok).toBe(true)
    expect(textOf(outcome)).toContain('https://demo.byatlas.site')
    const page = harness.fs.readBytes({ path: `${FOLDER}/index.html` })
    expect(decoded(page)).toContain('<title>demo</title>')
    expect(decoded(page)).toContain('window.atlas.storage')
    expect(harness.artifacts.commits).toHaveLength(1)
    expect(harness.artifacts.uploads.size).toBe(2)
  })

  it('keeps the index.html that the folder already holds', async () => {
    const harness = createRig({ artifacts: fakeArtifacts({ existing: ['demo'] }) })
    writeFile({ fs: harness.fs, path: `${FOLDER}/index.html`, content: '<html>mine</html>' })

    const outcome = await invoke({ rig: harness, name: 'artifact_create', input: { name: 'demo' } })

    expect(outcome.ok).toBe(true)
    expect(decoded(harness.fs.readBytes({ path: `${FOLDER}/index.html` }))).toBe(
      '<html>mine</html>',
    )
    expect(harness.artifacts.calls).toContain('create:demo')
    expect(harness.artifacts.commits).toHaveLength(1)
  })

  it('writes the starter beside the files the folder already holds', async () => {
    const harness = createRig()
    writeFile({ fs: harness.fs, path: `${FOLDER}/other.html`, content: '<html>other</html>' })

    const outcome = await invoke({ rig: harness, name: 'artifact_create', input: { name: 'demo' } })

    expect(outcome.ok).toBe(true)
    expect(decoded(harness.fs.readBytes({ path: `${FOLDER}/other.html` }))).toBe(
      '<html>other</html>',
    )
    expect(decoded(harness.fs.readBytes({ path: `${FOLDER}/index.html` }))).toContain(
      '<title>demo</title>',
    )
  })
})

describe('artifact_push', () => {
  it('publishes the source tree only, without a spec', async () => {
    const harness = createRig({ artifacts: fakeArtifacts({ existing: ['demo'] }) })
    writeFile({ fs: harness.fs, path: `${FOLDER}/index.html`, content: '<html>one</html>' })
    writeFile({ fs: harness.fs, path: `${FOLDER}/app.js`, content: 'console.log(1)' })
    writeFile({ fs: harness.fs, path: `${FOLDER}/.env`, content: 'SECRET=1' })
    writeFile({ fs: harness.fs, path: `${FOLDER}/node_modules/x/index.js`, content: 'skip' })

    const outcome = await invoke({ rig: harness, name: 'artifact_push', input: { name: 'demo' } })

    expect(outcome.ok).toBe(true)
    expect(harness.artifacts.uploads.size).toBe(4)
    const urls = [...harness.artifacts.uploads.keys()]
    expect(urls.filter((url) => url.includes('/src/'))).toHaveLength(2)
    expect(urls.filter((url) => url.includes('/dist/'))).toHaveLength(2)
    const commit = harness.artifacts.commits[0]
    expect(commit?.log).toBeUndefined()
    expect(commit?.spec).toBeUndefined()
    expect(textOf(outcome)).toContain('served as they are')
  })

  it('builds first, then publishes the source and dist trees with the log', async () => {
    const harness = createRig({
      artifacts: fakeArtifacts({ existing: ['demo'] }),
      commands: {
        'bun install': { exitCode: 0, output: 'installed\n' },
        'bun run build': {
          exitCode: 0,
          output: 'built\n',
          files: { 'dist/index.html': '<html>built</html>' },
        },
      },
    })
    writeFile({
      fs: harness.fs,
      path: `${FOLDER}/artifact.json`,
      content: JSON.stringify({
        build: { install: 'bun install', cmd: 'bun run build', outDir: 'dist', timeoutSec: 60 },
      }),
    })
    writeFile({ fs: harness.fs, path: `${FOLDER}/main.ts`, content: 'export const a = 1' })

    const outcome = await invoke({ rig: harness, name: 'artifact_push', input: { name: 'demo' } })

    expect(outcome.ok).toBe(true)
    const commit = harness.artifacts.commits[0]
    expect(commit?.log).toContain('installed')
    expect(commit?.log).toContain('built')
    expect(commit?.durationMs).toBeGreaterThanOrEqual(0)
    const urls = [...harness.artifacts.uploads.keys()]
    expect(urls.filter((url) => url.includes('/dist/'))).toHaveLength(1)
    expect(urls.filter((url) => url.includes('/src/'))).toHaveLength(2)
    expect(textOf(outcome)).toContain('1 built files')
  })

  it('gives every build step the spec timeout, so a replay finds the same step', async () => {
    const harness = createRig({
      artifacts: fakeArtifacts({ existing: ['demo'] }),
      commands: {
        'bun install': { exitCode: 0, output: 'installed\n' },
        'bun run build': {
          exitCode: 0,
          output: 'built\n',
          files: { 'dist/index.html': '<html>built</html>' },
        },
      },
    })
    writeFile({
      fs: harness.fs,
      path: `${FOLDER}/artifact.json`,
      content: JSON.stringify({
        build: { install: 'bun install', cmd: 'bun run build', outDir: 'dist', timeoutSec: 45 },
      }),
    })
    writeFile({ fs: harness.fs, path: `${FOLDER}/main.ts`, content: 'export const a = 1' })

    await invoke({ rig: harness, name: 'artifact_push', input: { name: 'demo' } })

    const timeouts = harness.calls.flatMap((call) =>
      call.op === 'exec' && call.timeoutMs !== undefined ? [call.timeoutMs] : [],
    )
    expect(timeouts).toEqual([45_000, 45_000])
  })

  it('pushes nothing when the build fails, and returns the log', async () => {
    const harness = createRig({
      artifacts: fakeArtifacts({ existing: ['demo'] }),
      commands: { 'bun run build': { exitCode: 1, output: 'boom\n' } },
    })
    writeFile({
      fs: harness.fs,
      path: `${FOLDER}/artifact.json`,
      content: JSON.stringify({ build: { cmd: 'bun run build', outDir: 'dist' } }),
    })
    writeFile({ fs: harness.fs, path: `${FOLDER}/main.ts`, content: 'export const a = 1' })

    const outcome = await invoke({ rig: harness, name: 'artifact_push', input: { name: 'demo' } })

    expect(outcome.ok).toBe(false)
    expect(textOf(outcome)).toContain('failed with exit code 1')
    expect(textOf(outcome)).toContain('boom')
    expect(harness.artifacts.calls).not.toContain('begin:demo')
    expect(harness.artifacts.commits).toHaveLength(0)
  })

  it('reports a daemon restart as an interrupted call, not a failed tool', async () => {
    const harness = createRig({
      artifacts: fakeArtifacts({ existing: ['demo'] }),
      interrupted: ['digestFile'],
    })
    writeFile({ fs: harness.fs, path: `${FOLDER}/index.html`, content: '<html></html>' })

    await expect(
      invoke({ rig: harness, name: 'artifact_push', input: { name: 'demo' } }),
    ).rejects.toThrow('interrupted by a daemon restart')
    expect(harness.artifacts.commits).toHaveLength(0)
  })

  it('points an unknown name at artifact_create', async () => {
    const harness = createRig()

    const outcome = await invoke({ rig: harness, name: 'artifact_push', input: { name: 'demo' } })

    expect(outcome.ok).toBe(false)
    expect(textOf(outcome)).toContain('does not exist')
    expect(textOf(outcome)).toContain('artifact_create')
  })

  it('refuses a spec that is not JSON', async () => {
    const harness = createRig({ artifacts: fakeArtifacts({ existing: ['demo'] }) })
    writeFile({ fs: harness.fs, path: `${FOLDER}/artifact.json`, content: '{' })
    writeFile({ fs: harness.fs, path: `${FOLDER}/index.html`, content: '<html></html>' })

    const outcome = await invoke({ rig: harness, name: 'artifact_push', input: { name: 'demo' } })

    expect(outcome.ok).toBe(false)
    expect(textOf(outcome)).toContain('artifact.json is not JSON')
  })
})

describe('artifact_list', () => {
  it('names each artifact with its URL and whether a folder holds it', async () => {
    const harness = createRig({ artifacts: fakeArtifacts({ existing: ['demo', 'other'] }) })
    writeFile({ fs: harness.fs, path: `${FOLDER}/index.html`, content: '<html></html>' })

    const outcome = await invoke({ rig: harness, name: 'artifact_list', input: {} })

    expect(textOf(outcome)).toContain(`demo  https://demo.byatlas.site  ${FOLDER}`)
    expect(textOf(outcome)).toContain('other  https://other.byatlas.site  no local folder')
  })
})

describe('artifact_pull', () => {
  it('replaces the folder with the live source', async () => {
    const harness = createRig({
      artifacts: fakeArtifacts({
        existing: ['demo'],
        sources: [{ path: 'index.html', url: 'https://source.test/index.html' }],
      }),
      downloads: { 'https://source.test/index.html': '<html>live</html>' },
    })
    writeFile({ fs: harness.fs, path: `${FOLDER}/old.html`, content: 'stale' })

    const outcome = await invoke({ rig: harness, name: 'artifact_pull', input: { name: 'demo' } })

    expect(outcome.ok).toBe(true)
    expect(harness.fs.exists({ path: `${FOLDER}/old.html` })).toBe(false)
    expect(decoded(harness.fs.readBytes({ path: `${FOLDER}/index.html` }))).toBe(
      '<html>live</html>',
    )
    expect(textOf(outcome)).toContain(FOLDER)
  })

  it('refuses to pull an artifact with no published source', async () => {
    const harness = createRig({ artifacts: fakeArtifacts({ existing: ['demo'] }) })

    const outcome = await invoke({ rig: harness, name: 'artifact_pull', input: { name: 'demo' } })

    expect(outcome.ok).toBe(false)
    expect(textOf(outcome)).toContain('no published source')
  })
})
