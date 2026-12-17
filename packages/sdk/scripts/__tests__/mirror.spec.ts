import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { COMP_AI_PACKAGE_NAME, SDK_PACKAGE_NAME, writeMirror } from '../mirror'

let root = ''
let dist = ''
let out = ''

function writeFixture(args: { path: string; text: string }): void {
  mkdirSync(join(args.path, '..'), { recursive: true })
  writeFileSync(args.path, args.text)
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'sdk-mirror-'))
  dist = join(root, 'dist')
  out = join(root, 'mirror')
  const manifest = { name: SDK_PACKAGE_NAME, version: '1.2.3', files: ['index.js', 'docs'] }
  writeFixture({ path: join(dist, 'package.json'), text: JSON.stringify(manifest) })
  writeFixture({ path: join(dist, 'index.js'), text: 'export const answer = 42\n' })
  writeFixture({
    path: join(dist, 'docs', 'guides', 'start.md'),
    text: `import { createAgent } from '${SDK_PACKAGE_NAME}'\nimport { bashTool } from '${SDK_PACKAGE_NAME}/tools'\n`,
  })
  writeFixture({ path: join(dist, 'types', 'index.d.ts'), text: 'export {}\n' })
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('writeMirror', () => {
  test('publishes the same version under the mirror name', () => {
    writeMirror({ dist, out, name: COMP_AI_PACKAGE_NAME })

    const manifest = JSON.parse(readFileSync(join(out, 'package.json'), 'utf8'))
    expect(manifest.name).toBe(COMP_AI_PACKAGE_NAME)
    expect(manifest.version).toBe('1.2.3')
  })

  test('renames every import in the shipped docs', () => {
    writeMirror({ dist, out, name: COMP_AI_PACKAGE_NAME })

    expect(readFileSync(join(out, 'docs', 'guides', 'start.md'), 'utf8')).toBe(
      `import { createAgent } from '${COMP_AI_PACKAGE_NAME}'\nimport { bashTool } from '${COMP_AI_PACKAGE_NAME}/tools'\n`,
    )
  })

  test('copies only the files the manifest ships and leaves the build untouched', () => {
    writeMirror({ dist, out, name: COMP_AI_PACKAGE_NAME })

    expect(readFileSync(join(out, 'index.js'), 'utf8')).toBe('export const answer = 42\n')
    expect(existsSync(join(out, 'types'))).toBe(false)
    expect(JSON.parse(readFileSync(join(dist, 'package.json'), 'utf8')).name).toBe(SDK_PACKAGE_NAME)
  })

  test('replaces a stale mirror', () => {
    writeFixture({ path: join(out, 'stale.md'), text: 'old\n' })

    writeMirror({ dist, out, name: COMP_AI_PACKAGE_NAME })

    expect(existsSync(join(out, 'stale.md'))).toBe(false)
  })
})
