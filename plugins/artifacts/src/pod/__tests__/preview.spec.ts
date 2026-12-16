import { describe, expect, it } from 'bun:test'

import { capturePreview, previewCommandOf, quoted } from '../preview'
import { fakeArtifacts } from './fake-artifacts'
import { invoke, rig, textOf, writeFile } from './support'
const FOLDER = '/atlas/workspaces/artifacts/demo'
const PREVIEW_URL = 'https://upload.test/sub-demo/1/preview.jpg'

const demoRig = (options: Parameters<typeof rig>[0]) => {
  const harness = rig(options)
  writeFile({ fs: harness.fs, path: `${FOLDER}/index.html`, content: '<html>one</html>' })
  return harness
}

const previewPutsOf = (harness: ReturnType<typeof rig>): readonly string[] =>
  [...harness.artifacts.uploads.keys()].filter((url) => url.endsWith('/preview.jpg'))

const previewRunsOf = (harness: ReturnType<typeof rig>): readonly string[] =>
  harness.calls
    .flatMap((op) => (op.op === 'exec' ? [op.argv[2] ?? ''] : []))
    .filter((command) => command.startsWith('node '))

describe('the preview capture', () => {
  it('captures and uploads nothing when the server grants no preview', async () => {
    const harness = demoRig({ artifacts: fakeArtifacts({ existing: ['demo'] }) })

    const outcome = await invoke({ rig: harness, name: 'artifact_push', input: { name: 'demo' } })

    expect(outcome.ok).toBe(true)
    expect(previewPutsOf(harness)).toHaveLength(0)
    expect(previewRunsOf(harness)).toHaveLength(0)
    expect(harness.artifacts.commits).toHaveLength(1)
  })

  it('uploads the captured image to the granted preview url after the commit', async () => {
    const harness = demoRig({
      artifacts: fakeArtifacts({ existing: ['demo'], preview: true }),
    })

    const outcome = await invoke({ rig: harness, name: 'artifact_push', input: { name: 'demo' } })

    expect(outcome.ok).toBe(true)
    expect(previewPutsOf(harness)).toEqual([PREVIEW_URL])
    expect(harness.artifacts.uploads.get(PREVIEW_URL)?.byteLength).toBe(8)
    const putIndex = harness.calls.findIndex((op) => op.op === 'putFile' && op.url === PREVIEW_URL)
    const runIndex = harness.calls.findIndex(
      (op) => op.op === 'exec' && (op.argv[2] ?? '').startsWith('node '),
    )
    expect(runIndex).toBeGreaterThanOrEqual(0)
    expect(putIndex).toBeGreaterThan(runIndex)
    const lastFilePut = harness.calls.reduce(
      (last, op, index) => (op.op === 'putFile' && !op.url.endsWith('/preview.jpg') ? index : last),
      -1,
    )
    expect(runIndex).toBeGreaterThan(lastFilePut)
    expect(harness.artifacts.commits).toHaveLength(1)
  })

  it('removes the temporary capture folder', async () => {
    const harness = demoRig({
      artifacts: fakeArtifacts({ existing: ['demo'], preview: true }),
    })

    await invoke({ rig: harness, name: 'artifact_push', input: { name: 'demo' } })

    const put = harness.calls.find((op) => op.op === 'putFile' && op.url === PREVIEW_URL)
    expect(put?.op).toBe('putFile')
    const removed = harness.calls.filter((op) => op.op === 'remove')
    expect(removed).toHaveLength(1)
    const folder = put?.op === 'putFile' ? put.path.slice(0, put.path.lastIndexOf('/')) : ''
    expect(removed[0]?.op === 'remove' ? removed[0].path : '').toBe(folder)
  })

  it('leaves the committed push alone when the capture fails', async () => {
    const harness = demoRig({
      artifacts: fakeArtifacts({ existing: ['demo'], preview: true }),
      previewFails: true,
    })

    const outcome = await invoke({ rig: harness, name: 'artifact_push', input: { name: 'demo' } })

    expect(outcome.ok).toBe(true)
    expect(textOf(outcome)).toContain('https://demo.byatlas.site')
    expect(harness.artifacts.commits).toHaveLength(1)
    expect(previewPutsOf(harness)).toHaveLength(0)
  })

  it('answers the reason instead of the image when the browser exit is not zero', async () => {
    const harness = demoRig({
      artifacts: fakeArtifacts({ existing: ['demo'] }),
      previewFails: true,
    })

    const capture = await capturePreview({
      ctx: harness.ctx,
      url: 'https://demo.byatlas.site',
      outPath: '/tmp/atlas-preview-test/preview.jpg',
      signal: new AbortController().signal,
    })

    expect(capture.ok).toBe(false)
    expect(capture.ok ? '' : capture.reason).toContain('exited with 1')
  })
})

describe('the preview command', () => {
  it('quotes every argument, so a quote in a url cannot break the command', () => {
    expect(quoted("https://x.test/a'b")).toBe("'https://x.test/a'\\''b'")
    expect(
      previewCommandOf({
        runnerPath: '/tmp/atlas-preview-1/preview.js',
        url: 'https://demo.byatlas.site',
        outPath: '/tmp/atlas-preview-1/preview.jpg',
      }),
    ).toBe(
      "node '/tmp/atlas-preview-1/preview.js' 'https://demo.byatlas.site' '/tmp/atlas-preview-1/preview.jpg'",
    )
  })
})
