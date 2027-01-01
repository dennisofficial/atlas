import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { chromiumPathOf } from '../chromium'

describe('chromiumPathOf', () => {
  let root = ''
  let manifest = ''

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'atlas-chromium-'))
    manifest = join(root, 'browsers.json')
    await writeFile(
      manifest,
      JSON.stringify({
        browsers: [
          { name: 'firefox', revision: '1' },
          { name: 'chromium', revision: '4321', browserVersion: '200.0' },
        ],
      }),
    )
  })

  afterAll(() => rm(root, { recursive: true, force: true }))

  it.each([
    ['x64', '/browsers/chromium-4321/chrome-linux64/chrome'],
    ['arm64', '/browsers/chromium-4321/chrome-linux/chrome'],
  ])('takes the revision of the image for %s', async (arch, path) => {
    expect(await chromiumPathOf({ manifest, browsers: '/browsers', arch })).toBe(path)
  })

  it('says the image has no Chromium when there is no manifest', async () => {
    await expect(
      chromiumPathOf({ manifest: join(root, 'absent.json'), browsers: '/browsers', arch: 'x64' }),
    ).rejects.toThrow(/no Chromium/)
  })
})
