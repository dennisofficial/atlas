import { spawn } from 'node:child_process'
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { describe, test } from 'bun:test'

const HERE = import.meta.dirname
const APP = dirname(HERE)
const WEB = join(APP, '../../apps/web')
const RENDERER = join(WEB, 'src/features/desktop/__tests__/browser-shortcut-renderer.tsx')
const FIXTURE = join(HERE, 'session-browser-fixture.ts')
const MAIN = join(HERE, 'shortcut-main.js')
const WORK = join(tmpdir(), `atlas-first-click-${process.pid}`)
const EVIDENCE = process.env.ATLAS_BROWSER_EVIDENCE ?? join(WORK, 'evidence')
const KEYBOARD = join(WORK, 'type-keys')
const ITERATIONS = Number(process.env.ATLAS_FIRST_CLICK_STRESS ?? '0')

async function build() {
  mkdirSync(WORK, { recursive: true })
  const result = await Bun.build({
    entrypoints: [RENDERER],
    outdir: WORK,
    naming: 'renderer.js',
    target: 'browser',
    format: 'esm',
    splitting: false,
    tsconfig: join(WEB, 'tsconfig.json'),
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [
      {
        name: 'session-browser-fixture',
        setup(builder) {
          builder.onResolve(
            { filter: /^@\/features\/sessions\/data\/session-browser-api$/ },
            () => ({ path: FIXTURE }),
          )
        },
      },
    ],
  })
  if (!result.success) throw new Error(result.logs.map(String).join('\n'))
  copyFileSync(join(HERE, 'shortcut-host.html'), join(WORK, 'shortcut-host.html'))
  const compiled = Bun.spawnSync(['swiftc', join(HERE, 'type-keys.swift'), '-o', KEYBOARD])
  if (compiled.exitCode !== 0) throw new Error(Buffer.from(compiled.stderr).toString())
}

async function once(iteration) {
  const { default: electronPath } = await import('electron')
  const child = spawn(electronPath, [MAIN], {
    cwd: APP,
    env: {
      ...process.env,
      ATLAS_BROWSER_E2E_DIR: WORK,
      ATLAS_BROWSER_EVIDENCE: EVIDENCE,
      ATLAS_MAC_KEYBOARD: KEYBOARD,
      ATLAS_SHORTCUT_SCENARIO: 'first-click',
      ATLAS_FIRST_CLICK_ITERATION: String(iteration),
    },
  })
  const out = []
  child.stdout.on('data', (chunk) => out.push(chunk))
  child.stderr.on('data', () => undefined)
  const timer = setTimeout(() => child.kill('SIGKILL'), 60_000)
  const code = await new Promise((resolve) => child.on('close', resolve))
  clearTimeout(timer)
  const line = Buffer.concat(out)
    .toString()
    .split('\n')
    .filter((entry) => entry.startsWith('RESULT '))
    .at(-1)
  if (line === undefined) return { iteration, code, error: 'no RESULT' }
  const report = JSON.parse(line.slice('RESULT '.length))
  return { iteration, code, error: report.error, ...report.firstClick }
}

describe.skipIf(ITERATIONS === 0)('first OS click stress', () => {
  test(
    'records where the first OS click of each launch goes',
    async () => {
      await build()
      const runs = []
      for (let iteration = 0; iteration < ITERATIONS; iteration += 1) {
        const run = await once(iteration)
        runs.push(run)
        console.log(`FIRST_CLICK ${JSON.stringify(run)}`)
      }
      const settles = runs.flatMap((run) => run.settles ?? [])
      const summary = {
        gate: runs[0]?.gate ?? 'point-at-page',
        iterations: runs.length,
        errors: runs.filter((run) => run.error !== undefined).length,
        firstMissed: runs.filter((run) => run.first?.domMs === null).length,
        firstMissedHostDown: runs.filter(
          (run) => run.first?.domMs === null && run.first.hostDowns > 0,
        ).length,
        firstMissedPageDown: runs.filter(
          (run) => run.first?.domMs === null && run.first.pageDowns > 0,
        ).length,
        firstMissedPageUp: runs.filter((run) => run.first?.domMs === null && run.first.pageUps > 0)
          .length,
        firstMissedSpyPointer: runs.filter(
          (run) => run.first?.domMs === null && (run.first.spy?.pointerdown ?? 0) > 0,
        ).length,
        firstMissedSpyUp: runs.filter(
          (run) => run.first?.domMs === null && (run.first.spy?.mouseup ?? 0) > 0,
        ).length,
        secondMissed: runs.filter((run) => run.second?.domMs === null).length,
        notFrontBefore: runs.filter(
          (run) => run.frontBefore !== undefined && run.frontBefore !== run.pid,
        ).length,
        chordMissed: runs.filter((run) => run.chord?.addressMs === null).length,
        linkMissed: runs.filter((run) => run.link?.ms === null).length,
        settleMaxMs: Math.max(0, ...settles.map((entry) => entry.ms)),
        settleOver10Ms: settles.filter((entry) => entry.ms >= 10).length,
        settleReposts: settles.filter((entry) => entry.reposts > 0).length,
        settles: settles.length,
      }
      mkdirSync(EVIDENCE, { recursive: true })
      writeFileSync(
        join(EVIDENCE, `first-click-${summary.gate}-${process.pid}.json`),
        JSON.stringify({ summary, runs }, null, 1),
      )
      console.log(`FIRST_CLICK_SUMMARY ${JSON.stringify(summary)}`)
    },
    { timeout: 3_600_000 },
  )
})
