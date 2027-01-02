import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it, spyOn } from 'bun:test'

import { localKeeper } from '../../../keeper/local'
import { ShellsRegistry } from '../registry'

const homes: string[] = []

afterEach(() => {
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true })
})

const registryOn = () => {
  const home = mkdtempSync(join(tmpdir(), 'atlas-shells-launch-'))
  homes.push(home)
  const keeper = localKeeper()
  const registry = new ShellsRegistry({ env: { PATH: process.env.PATH }, home, keeper })
  return { home, keeper, registry }
}

describe('launching a shell', () => {
  it('asks the keeper for the process at once, so a handover cannot come between', async () => {
    const { home, keeper, registry } = registryOn()
    const spawn = spyOn(keeper, 'spawn')

    const launched = registry.launch({
      op: { op: 'shells.launch', shellId: 'shell', command: 'true', cwd: home },
      key: 'k',
    })

    expect(spawn).toHaveBeenCalledTimes(1)
    await launched
    await registry.stop()
  })
})
