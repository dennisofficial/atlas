import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, it } from 'bun:test'

import { rigProjectFilesSourceOf } from '../rig-project-files'

const enters = async (path: string): Promise<void> => {
  for (let attempt = 0; attempt < 200 && !existsSync(path); attempt += 1) {
    await new Promise<void>((resolve) => setTimeout(resolve, 5))
  }
}

describe('rigProjectFilesSourceOf', () => {
  it('reads the mounts the scenario wrote', async () => {
    const root = mkdtempSync(join(tmpdir(), 'atlas-rig-mounts-'))
    const file = join(root, 'mounts.json')
    writeFileSync(file, JSON.stringify([{ path: 'mounted.txt', contents: 'x', mode: 384 }]))
    try {
      const mounts = await rigProjectFilesSourceOf({ file }).read({
        userId: 'user-1',
        projectId: 'proj-1',
      })
      expect(mounts).toEqual([{ path: 'mounted.txt', contents: 'x', mode: 384 }])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('holds the read until the gate is released', async () => {
    const root = mkdtempSync(join(tmpdir(), 'atlas-rig-mounts-'))
    const file = join(root, 'mounts.json')
    const gate = join(root, 'gate')
    writeFileSync(file, JSON.stringify([{ path: 'mounted.txt', contents: 'x' }]))
    try {
      const pending = rigProjectFilesSourceOf({ file, gate }).read({
        userId: 'user-1',
        projectId: 'proj-1',
      })
      await enters(`${gate}.entered`)
      expect(existsSync(`${gate}.entered`)).toBe(true)
      writeFileSync(gate, '1')
      expect(await pending).toEqual([{ path: 'mounted.txt', contents: 'x', mode: 0o600 }])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
