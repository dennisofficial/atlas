import { describe, expect, it } from 'bun:test'

import { fakeArtifacts } from './fake-artifacts'
import { invoke, rig, textOf, writeFile } from './support'

const FOLDER = '/atlas/workspaces/artifacts/stale'

const remove = async (args: { harness: ReturnType<typeof rig>; name: string }) =>
  await invoke({ rig: args.harness, name: 'artifact_delete', input: { name: args.name } })

describe('artifact_delete', () => {
  it('deletes an artifact the account owns and names the URL that stopped serving', async () => {
    const harness = rig({ artifacts: fakeArtifacts({ existing: ['stale', 'kept'] }) })

    const outcome = await remove({ harness, name: 'stale' })

    expect(outcome.ok).toBe(true)
    expect(textOf(outcome)).toContain('Deleted stale')
    expect(textOf(outcome)).toContain('https://stale.byatlas.site no longer serves')
    expect([...harness.artifacts.artifacts.keys()]).toEqual(['kept'])
    expect(harness.artifacts.calls).toEqual(['delete:stale'])
  })

  it('leaves the local folder and says it still holds the files', async () => {
    const harness = rig({ artifacts: fakeArtifacts({ existing: ['stale'] }) })
    writeFile({ fs: harness.fs, path: `${FOLDER}/index.html`, content: '<html></html>' })

    const outcome = await remove({ harness, name: 'stale' })

    expect(textOf(outcome)).toContain(`The local folder ${FOLDER} still holds its files`)
    expect(harness.fs.exists({ path: `${FOLDER}/index.html` })).toBe(true)
    expect(outcome.ok ? outcome.output : undefined).toEqual({
      name: 'stale',
      url: 'https://stale.byatlas.site',
      folder: FOLDER,
    })
  })

  it('refuses a name the account does not own with the control plane reason', async () => {
    const harness = rig()

    const outcome = await remove({ harness, name: 'missing' })

    expect(outcome.ok).toBe(false)
    expect(textOf(outcome)).toContain('no artifact named missing')
  })

  it('refuses a name that is not an artifact slug', async () => {
    const harness = rig({ artifacts: fakeArtifacts({ existing: ['stale'] }) })

    const outcome = await remove({ harness, name: '../stale' })

    expect(outcome.ok).toBe(false)
    expect(harness.artifacts.calls).toEqual([])
  })
})
