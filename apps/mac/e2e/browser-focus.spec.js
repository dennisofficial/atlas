import { describe, expect, test } from 'bun:test'

import { runElectron } from './run-electron.js'

const MAIN = `${import.meta.dirname}/browser-focus-main.js`
const ENABLED = process.env.ATLAS_BROWSER_E2E === '1' && process.platform === 'darwin'

const COMPOSER = { composer: true, page: false, typing: true }
const PAGE = { composer: false, page: true, typing: false }

describe.skipIf(!ENABLED)('native focus while an agent drives the browser', () => {
  test(
    'every agent action works and leaves the keyboard where the operator put it',
    async () => {
      const result = await runElectron(MAIN)
      if (result.error !== undefined) throw new Error(result.error)

      for (const { name, before, after, ok, message } of result.steps)
        expect({ name, before, after, ok, message }).toEqual({
          name,
          before: COMPOSER,
          after: COMPOSER,
          ok: true,
          message,
        })

      expect(result.values).toEqual({
        typed: 'hello',
        pressed: 'hellox',
        erased: '',
        filled: 'a@b.co',
        cleared: '',
        submits: 1,
        tabbedTo: 'secret',
        'Same frame': 'words!z',
        'Cross frame': 'words!z',
        afterFrame: 'back!',
        landedOn: '/elsewhere',
        elsewhere: 'new process',
      })
      expect(result.apart).toEqual({
        before: true,
        typed: true,
        overlaid: true,
        value: 'elsewhere!x',
      })
      expect(result.chosen).toEqual(PAGE)
      expect(result.kept).toEqual(PAGE)
    },
    { timeout: 130_000 },
  )
})
