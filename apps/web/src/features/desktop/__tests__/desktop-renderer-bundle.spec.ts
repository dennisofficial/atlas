import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, test } from 'bun:test'

const HERE = import.meta.dirname
const WEB = join(HERE, '../../../..')
const MAC = join(WEB, '../mac')
const RENDERER = join(HERE, 'browser-shortcut-renderer.tsx')
const FIXTURE = join(MAC, 'e2e/session-browser-fixture.ts')

const nextModulesIn = async (entrypoint: string): Promise<string[]> => {
  const outdir = mkdtempSync(join(tmpdir(), 'atlas-desktop-bundle-'))
  const reached: string[] = []
  try {
    const build = await Bun.build({
      entrypoints: [entrypoint],
      outdir,
      naming: 'renderer.js',
      target: 'browser',
      format: 'esm',
      splitting: false,
      tsconfig: join(WEB, 'tsconfig.json'),
      define: { 'process.env.NODE_ENV': '"production"' },
      plugins: [
        {
          name: 'no-next-router',
          setup(builder) {
            builder.onResolve(
              { filter: /^@\/features\/sessions\/data\/session-browser-api$/ },
              () => ({
                path: FIXTURE,
              }),
            )
            builder.onResolve({ filter: /^next(\/|$)/ }, (args) => {
              reached.push(args.path)
            })
          },
        },
      ],
    })
    expect(build.success).toBe(true)
  } finally {
    rmSync(outdir, { recursive: true, force: true })
  }
  return reached
}

describe('the desktop e2e renderer bundle', () => {
  test('never pulls in the Next router, which reads process.env and throws in a bare browser', async () => {
    const reached = await nextModulesIn(RENDERER)
    expect([...new Set(reached)]).toEqual([])
  })
})
