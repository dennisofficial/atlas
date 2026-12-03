import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { assembledBundleOf, reportOf } from './bundle'

const APP_ROOT = path.join(import.meta.dir, '..', '..')

const hermesCompilerRootOf = (): string => {
  const reactNative = path.dirname(
    require.resolve('react-native/package.json', { paths: [APP_ROOT] }),
  )
  return path.dirname(require.resolve('hermes-compiler/package.json', { paths: [reactNative] }))
}

const hermesTagOf = (): string => {
  const manifest = JSON.parse(
    readFileSync(path.join(hermesCompilerRootOf(), 'package.json'), 'utf8'),
  )
  return `hermes-v${manifest.version}`
}

const hermescOf = (): string =>
  path.join(
    hermesCompilerRootOf(),
    'hermesc',
    process.platform === 'darwin' ? 'osx-bin' : 'linux64-bin',
    'hermesc',
  )

const run = ({ command, env }: { command: string[]; env?: Record<string, string> }): string => {
  const result = Bun.spawnSync(command, {
    cwd: APP_ROOT,
    env: { ...process.env, ...env },
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const output = `${result.stdout.toString()}${result.stderr.toString()}`
  if (result.exitCode !== 0) throw new Error(`${command.join(' ')} failed:\n${output}`)
  return output
}

const exportedBundleOf = (workDir: string): string => {
  const outputDir = path.join(workDir, 'dist')
  run({
    command: [
      'bunx',
      'expo',
      'export',
      '--platform',
      'ios',
      '--no-bytecode',
      '--output-dir',
      outputDir,
    ],
    env: { EXPO_NO_BUNDLE_SPLITTING: '1' },
  })
  const bundleDir = path.join(outputDir, '_expo', 'static', 'js', 'ios')
  const entry = readdirSync(bundleDir).find((name) => /^entry-.*\.js$/.test(name))
  if (entry === undefined) throw new Error(`no iOS entry bundle in ${bundleDir}`)
  return path.join(bundleDir, entry)
}

const check = ({ vm, bundlePath }: { vm: string; bundlePath: string | undefined }) => {
  const workDir = mkdtempSync(path.join(tmpdir(), 'hermes-check-'))
  const bundle = readFileSync(bundlePath ?? exportedBundleOf(workDir), 'utf8')
  const source = path.join(workDir, 'check.js')
  const bytecode = path.join(workDir, 'check.hbc')
  writeFileSync(
    source,
    assembledBundleOf({
      bundle,
      prelude: readFileSync(path.join(import.meta.dir, 'prelude.js'), 'utf8'),
      epilogue: readFileSync(path.join(import.meta.dir, 'epilogue.js'), 'utf8'),
    }),
  )
  run({ command: [hermescOf(), '-emit-binary', '-O', '-w', '-out', bytecode, source] })
  const result = Bun.spawnSync([vm, '-Xmicrotask-queue', '-b', bytecode], {
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const output = `${result.stdout.toString()}${result.stderr.toString()}`
  console.log(output)
  const report = reportOf({ output, exitCode: result.exitCode })
  if (report.failures.length > 0) {
    console.error(`Hermes check failed:\n${report.failures.join('\n')}`)
    process.exit(1)
  }
  console.log(`Hermes check passed: ${report.routes} route modules loaded and the formulas drew.`)
}

const argOf = (name: string): string | undefined => {
  const at = process.argv.indexOf(name)
  return at < 0 ? undefined : process.argv[at + 1]
}

if (process.argv.includes('--hermes-tag')) {
  console.log(hermesTagOf())
} else {
  const vm = argOf('--vm') ?? process.env.HERMES_VM
  if (vm === undefined) throw new Error('pass --vm <path to the hermes binary> or set HERMES_VM')
  check({ vm, bundlePath: argOf('--bundle') })
}
