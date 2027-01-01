import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { z } from 'zod'

const IMAGE_BROWSERS_DIR = '/opt/playwright'
const IMAGE_MANIFEST = '/opt/playwright-runner/node_modules/playwright-core/browsers.json'

const manifestSchema = z.object({
  browsers: z.array(z.object({ name: z.string(), revision: z.string() })),
})

const revisionIn = async (manifest: string): Promise<string | undefined> => {
  try {
    const parsed = manifestSchema.parse(JSON.parse(await readFile(manifest, 'utf8')))
    return parsed.browsers.find((browser) => browser.name === 'chromium')?.revision
  } catch {
    return undefined
  }
}

export const chromiumPathOf = async (
  args: { manifest?: string; browsers?: string; arch?: string } = {},
): Promise<string> => {
  const manifest = args.manifest ?? IMAGE_MANIFEST
  const revision = await revisionIn(manifest)
  if (revision === undefined) {
    throw new Error(`this sandbox image has no Chromium: ${manifest} names no revision`)
  }
  const folder = (args.arch ?? process.arch) === 'arm64' ? 'chrome-linux' : 'chrome-linux64'
  return join(args.browsers ?? IMAGE_BROWSERS_DIR, `chromium-${revision}`, folder, 'chrome')
}
