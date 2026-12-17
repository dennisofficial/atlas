import { afterAll } from 'bun:test'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { PRELOAD_PATH } from '../index'

const roots: string[] = []
afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
})

export class Fixture {
  readonly root = realpathSync(mkdtempSync(join(tmpdir(), 'bun-test-incremental-')))

  constructor(files: Record<string, string>) {
    roots.push(this.root)
    this.write({ 'package.json': '{ "name": "fx", "private": true, "workspaces": [] }', ...files })
  }

  write(files: Record<string, string>) {
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(this.root, path)), { recursive: true })
      writeFileSync(join(this.root, path), content)
    }
  }

  run(mode: string, args: string[] = [], extraEnv: Record<string, string> = {}) {
    return this.runIn({ project: '.', mode, args, extraEnv })
  }

  runIn(params: {
    project: string
    mode: string
    args?: string[]
    extraEnv?: Record<string, string>
  }) {
    const { project, mode, args = [], extraEnv = {} } = params
    const summary = join(this.root, 'summary.json')
    const result = Bun.spawnSync(['bun', 'test', '--preload', PRELOAD_PATH, ...args], {
      cwd: join(this.root, project),
      env: {
        ...process.env,
        BUN_TEST_INCREMENTAL: mode,
        BUN_TEST_INCREMENTAL_REPO_ROOT: this.root,
        BUN_TEST_INCREMENTAL_CACHE_DIR: join(this.root, '.cache'),
        BUN_TEST_INCREMENTAL_SUMMARY: summary,
        ...extraEnv,
      },
    })
    const parsed = JSON.parse(readFileSync(summary, 'utf8'))
    return {
      exitCode: result.exitCode,
      executed: (parsed.executedFiles as string[]).sort(),
      failed: (parsed.failedFiles as string[]).sort(),
      recorded: parsed.recorded as number,
      reused: parsed.reused as number,
      output: result.stdout.toString() + result.stderr.toString(),
    }
  }
}
