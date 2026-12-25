import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const packageDir = join(here, '..')

const run = (command: string, args: readonly string[]): void => {
  execFileSync(command, args, {
    cwd: packageDir,
    stdio: 'inherit',
    env: { ...process.env, NODE_OPTIONS: '--max-old-space-size=8192' },
  })
}

run('bunx', ['tsc6', '-p', 'tsconfig.dts.json'])
run('bunx', ['tsc6', '-p', 'tsconfig.dts.react.json'])
run('bunx', ['rollup', '-c', 'rollup.dts.config.mjs'])
