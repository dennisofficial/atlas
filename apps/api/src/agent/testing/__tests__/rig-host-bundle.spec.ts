import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterAll, describe, expect, it } from 'bun:test'

import { bundleEntry, bundleEntryInChild, removeEndedBundles } from '../rig-host-bundle'
import { hostCommandOf } from '../rig-process'

const root = realpathSync(mkdtempSync(join(tmpdir(), 'atlas-host-bundle-spec-')))
afterAll(() => rmSync(root, { recursive: true, force: true }))

const locationsOf = async (moduleSource: string): Promise<unknown> => {
  const home = mkdtempSync(join(root, 'case-'))
  mkdirSync(join(home, 'nested'))
  writeFileSync(join(home, 'nested/module.ts'), moduleSource)
  writeFileSync(
    join(home, 'entry.ts'),
    "import { found } from './nested/module'\nconsole.log(JSON.stringify(found))\n",
  )
  const bundle = await bundleEntry({ entry: join(home, 'entry.ts'), outdir: join(home, 'out') })
  rmSync(join(home, 'entry.ts'))
  const child = Bun.spawn({ cmd: ['bun', bundle], cwd: root, stdout: 'pipe', stderr: 'inherit' })
  const printed: unknown = JSON.parse(await new Response(child.stdout).text())
  return JSON.parse(JSON.stringify(printed).replaceAll(home, '<home>'))
}

describe('bundleEntry', () => {
  it('keeps every module at the location of its source file', async () => {
    const found = await locationsOf(
      `export const found: string[] = [
        import.meta.url,
        import.meta.dir,
        import.meta.dirname,
        import.meta.path,
        import.meta.filename,
      ]`,
    )

    expect(found).toEqual([
      'file://<home>/nested/module.ts',
      '<home>/nested',
      '<home>/nested',
      '<home>/nested/module.ts',
      '<home>/nested/module.ts',
    ])
  })
})

describe('bundleEntryInChild', () => {
  it('builds the same bundle as this process does', async () => {
    const home = mkdtempSync(join(root, 'child-'))
    const entry = join(home, 'entry.ts')
    writeFileSync(entry, 'console.log(import.meta.path)\n')

    const built = await bundleEntryInChild({ entry, outdir: join(home, 'child') })
    const expected = await bundleEntry({ entry, outdir: join(home, 'own') })

    expect(await Bun.file(built).text()).toBe(await Bun.file(expected).text())
  })

  it('names the entry and the reason when the build fails', async () => {
    const home = mkdtempSync(join(root, 'broken-'))
    const entry = join(home, 'entry.ts')
    writeFileSync(entry, "import './missing'\n")

    const built = bundleEntryInChild({ entry, outdir: join(home, 'out') })

    await expect(built).rejects.toThrow(/could not bundle .*entry\.ts: [\s\S]*missing/)
  })
})

describe('removeEndedBundles', () => {
  it('removes the bundle of an ended process and keeps every other directory', async () => {
    const ended = Bun.spawn({ cmd: ['true'], cwd: root })
    await ended.exited
    const parent = mkdtempSync(join(root, 'bundles-'))
    const running = `atlas-fault-rig-bundle-${process.pid}-aaaaaa`
    const foreign = `atlas-fault-rig-host-${ended.pid}-aaaaaa`
    for (const name of [`atlas-fault-rig-bundle-${ended.pid}-aaaaaa`, running, foreign]) {
      mkdirSync(join(parent, name))
    }

    removeEndedBundles(parent)

    expect(readdirSync(parent).sort()).toEqual([running, foreign].sort())
  })
})

describe('hostCommandOf', () => {
  it('names the source entry after the bundle, so the spec is keyed on the source', () => {
    const command = hostCommandOf({
      entry: '/repo/host.ts',
      bundle: '/tmp/host.js',
      cgroupDir: undefined,
    })

    expect(command).toEqual(['bun', '/tmp/host.js', '/repo/host.ts'])
  })

  it('runs the source entry itself when there is no bundle', () => {
    const command = hostCommandOf({
      entry: '/repo/host.ts',
      bundle: undefined,
      cgroupDir: undefined,
    })

    expect(command).toEqual(['bun', '/repo/host.ts'])
  })

  it('joins the cgroup before it runs the same bundle', async () => {
    const cgroupDir = mkdtempSync(join(root, 'cgroup-'))
    const bundle = join(root, 'print-args.js')
    writeFileSync(bundle, 'console.log(JSON.stringify([process.pid, ...process.argv.slice(1)]))')

    const cmd = hostCommandOf({ entry: '/repo/host.ts', bundle, cgroupDir })
    const child = Bun.spawn({ cmd, cwd: root, stdout: 'pipe', stderr: 'inherit' })
    const printed: unknown = JSON.parse(await new Response(child.stdout).text())

    const joined = Number(await Bun.file(join(cgroupDir, 'cgroup.procs')).text())
    expect(printed).toEqual([joined, bundle, '/repo/host.ts'])
  })
})
