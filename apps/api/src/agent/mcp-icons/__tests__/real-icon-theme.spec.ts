import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'bun:test'
import {
  BLENDS_BELOW_SHARE,
  DARK_BACKGROUND,
  LIGHT_BACKGROUND,
  visibleShareOf,
} from '@dltech/atlas-plugin-mcp/core'

import { EIconMediaType } from '../icon-files'
import { pixelsOf } from '../icon-pixels'
import { themedFilesOf } from '../icon-theming'

const FIXTURES = join(import.meta.dir, 'fixtures')

const ICONS = [
  'linear-light',
  'linear-dark',
  'paper-dark',
  'wispr',
  'notion',
  'vercel-light',
] as const

const SERVERS = [
  { name: 'Linear', light: 'linear-light', dark: 'linear-dark' },
  { name: 'Paper', light: null, dark: 'paper-dark' },
  { name: 'Wispr Flow', light: 'wispr', dark: 'wispr' },
  { name: 'Notion', light: 'notion', dark: 'notion' },
  { name: 'Vercel', light: 'vercel-light', dark: null },
] as const

const loadFixture = async (name: string) => ({
  bytes: new Uint8Array(readFileSync(join(FIXTURES, `${name}.png`))),
  mediaType: EIconMediaType.Png,
})

const shareOn = (args: { name: string; background: typeof DARK_BACKGROUND }) => {
  const image = pixelsOf({
    bytes: new Uint8Array(readFileSync(join(FIXTURES, `${args.name}.png`))),
    mediaType: EIconMediaType.Png,
  })
  if (image === undefined) throw new Error(`${args.name} did not decode`)
  return visibleShareOf({ ...image, background: args.background })
}

describe('the real MCP server icons', () => {
  for (const name of ICONS) {
    it(`does not blend ${name} into the dark page`, () => {
      expect(shareOn({ name, background: DARK_BACKGROUND })).toBeGreaterThanOrEqual(
        BLENDS_BELOW_SHARE,
      )
    })

    it(`does not blend ${name} into the light page`, () => {
      expect(shareOn({ name, background: LIGHT_BACKGROUND })).toBeGreaterThanOrEqual(
        BLENDS_BELOW_SHARE,
      )
    })
  }

  for (const server of SERVERS) {
    it(`sets no edge flag for ${server.name}`, async () => {
      const themed = await themedFilesOf({
        light: server.light,
        dark: server.dark,
        load: async (file) => await loadFixture(file),
      })
      expect(themed).toBeDefined()
      expect(themed?.lightEdge).toBeUndefined()
      expect(themed?.darkEdge).toBeUndefined()
    })
  }
})
