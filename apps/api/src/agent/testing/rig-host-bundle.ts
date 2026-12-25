import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, extname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

import type { BunPlugin, Loader } from 'bun'

const SOURCE_FILE = /\.[cm]?[jt]sx?$/
const OWN_LOCATION = /\bimport\.meta\.(url|dirname|dir|path|filename)\b/g

const loaderOf = (path: string): Loader => {
  const extension = extname(path)
  if (extension === '.tsx') return 'tsx'
  return extension.endsWith('ts') ? 'ts' : 'jsx'
}

const ownLocationOf = (args: { path: string; property: string }): string => {
  if (args.property === 'url') return pathToFileURL(args.path).href
  return args.property.startsWith('dir') ? dirname(args.path) : args.path
}

const keepSourceLocations: BunPlugin = {
  name: 'keep-source-locations',
  setup(build) {
    build.onLoad({ filter: SOURCE_FILE }, ({ path }) => {
      const source = readFileSync(path, 'utf8')
      const contents = source.replace(OWN_LOCATION, (_, property: string) =>
        JSON.stringify(ownLocationOf({ path, property })),
      )
      return contents === source ? undefined : { contents, loader: loaderOf(path) }
    })
  },
}

const bundlePathOf = (args: { entry: string; outdir: string }): string =>
  join(args.outdir, `${basename(args.entry, extname(args.entry))}.js`)

export const bundleEntry = async (args: { entry: string; outdir: string }): Promise<string> => {
  await Bun.build({
    entrypoints: [args.entry],
    outdir: args.outdir,
    target: 'bun',
    plugins: [keepSourceLocations],
  })
  return bundlePathOf(args)
}

const builderScript = join(import.meta.dir, 'build-rig-host-bundle.ts')

/** bundling in this process would record every source file as text the spec read, so a type-only edit would rerun it */
export const bundleEntryInChild = async (args: {
  entry: string
  outdir: string
}): Promise<string> => {
  const child = Bun.spawn({
    cmd: ['bun', builderScript, args.entry, args.outdir],
    stdout: 'ignore',
    stderr: 'pipe',
  })
  const [stderr, exitCode] = await Promise.all([new Response(child.stderr).text(), child.exited])
  if (exitCode !== 0) throw new Error(`could not bundle ${args.entry}: ${stderr}`)
  return bundlePathOf(args)
}

const BUNDLE_DIR = /^atlas-fault-rig-bundle-(\d+)-/

const isRunning = (pid: number): boolean => {
  try {
    process.kill(pid, 0)
    return true
  } catch (error: unknown) {
    return !(error instanceof Error && 'code' in error && error.code === 'ESRCH')
  }
}

/** `bun test` fires no exit event, so each run removes the bundles that ended runs left behind */
export const removeEndedBundles = (parent: string): void => {
  for (const name of readdirSync(parent)) {
    const owner = BUNDLE_DIR.exec(name)?.[1]
    if (owner === undefined || isRunning(Number(owner))) continue
    rmSync(join(parent, name), { recursive: true, force: true })
  }
}

const bundles = new Map<string, Promise<string>>()

/** one bundle per test process: a host loads it in half the time it takes to load thousands of source files */
export const hostBundleOf = (entry: string): Promise<string> => {
  const known = bundles.get(entry)
  if (known !== undefined) return known
  removeEndedBundles(tmpdir())
  const outdir = mkdtempSync(join(tmpdir(), `atlas-fault-rig-bundle-${process.pid}-`))
  const bundle = bundleEntryInChild({ entry, outdir })
  bundles.set(entry, bundle)
  return bundle
}
