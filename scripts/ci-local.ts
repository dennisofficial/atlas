import { homedir } from 'node:os'
import { join } from 'node:path'

import { affectedApps } from '../packages/core/src/version/release-affected'

import {
  CI_LOCAL_CONCURRENCY,
  type CiLocalPlan,
  ciLocalPlan,
  EReachApp,
  type LocalGroup,
  type LocalStep,
  reachedFromFlag,
} from './ci-local-plan'
import { nonEmptyLines, run, workspaceManifests } from './workspace-manifests'

const ROOT = join(import.meta.dirname, '..')

type StepResult = { step: LocalStep; ok: boolean; ms: number }

function mergeBase(): string | undefined {
  try {
    run(['git', 'fetch', '--quiet', 'origin', 'main'])
    return run(['git', 'merge-base', 'origin/main', 'HEAD']).trim()
  } catch {
    return undefined
  }
}

function changedPathsSince(base: string): readonly string[] {
  return [
    ...nonEmptyLines(run(['git', 'diff', '--name-only', base])),
    ...nonEmptyLines(run(['git', 'ls-files', '--others', '--exclude-standard'])),
  ]
}

async function reachedApps(): Promise<ReadonlySet<EReachApp>> {
  const everyApp = Object.values(EReachApp)
  const base = mergeBase()
  if (base === undefined) {
    console.error('no merge base with origin/main; every app counts as reached')
    return new Set(everyApp)
  }
  const reached = affectedApps({
    manifests: await workspaceManifests(),
    apps: everyApp,
    changedPaths: changedPathsSince(base),
  })
  return new Set(everyApp.filter((app) => reached.includes(app)))
}

function turboEnv(): Record<string, string> {
  const token = process.env.TURBO_TOKEN ?? process.env.VERCEL_TOKEN
  if (token === undefined || token === '') return {}
  return { TURBO_TOKEN: token, TURBO_TEAM: process.env.TURBO_TEAM ?? 'comp-ai' }
}

function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`
}

async function runStep(step: LocalStep): Promise<StepResult> {
  console.log(`\n>>> start  ${step.job}: ${step.name}`)
  const started = performance.now()
  const child = Bun.spawn({
    cmd: ['sh', '-c', `{ ${step.command} ; } 2>&1`],
    cwd: join(ROOT, step.cwd),
    env: { ...process.env, ...step.env },
    stdout: 'pipe',
  })
  const output = await new Response(child.stdout).text()
  const code = await child.exited
  const ms = performance.now() - started
  const verdict = code === 0 ? 'pass' : `FAIL (exit ${code})`
  process.stdout.write(
    `\n=== ${step.job}: ${step.name}  ${verdict} in ${seconds(ms)}\n$ ${step.command}\n`,
  )
  process.stdout.write(output)
  return { step, ok: code === 0, ms }
}

async function runGroup(group: LocalGroup): Promise<StepResult[]> {
  const results: StepResult[] = []
  for (const step of group.steps) results.push(await runStep(step))
  console.log(`\n--- lane ${group.name} done`)
  return results
}

async function runGroups(args: {
  groups: readonly LocalGroup[]
  limit: number
}): Promise<StepResult[]> {
  const { groups, limit } = args
  const results: StepResult[] = []
  const waiting = [...groups]
  let free = Math.max(1, limit)
  let running = 0
  await new Promise<void>((resolve) => {
    const settle = () => {
      if (waiting.length === 0 && running === 0) resolve()
    }
    const pump = () => {
      while (waiting.length > 0 && free > 0) {
        const group = waiting.shift()
        if (group === undefined) break
        free -= 1
        running += 1
        void runGroup(group).then((groupResults) => {
          results.push(...groupResults)
          free += 1
          running -= 1
          pump()
          settle()
        })
        settle()
      }
      settle()
    }
    pump()
  })
  return results
}

function byPlanOrder(plan: CiLocalPlan, results: readonly StepResult[]): StepResult[] {
  const ordered = [...plan.prerun, ...plan.groups.flatMap((group) => group.steps)]
  const byStep = new Map(results.map((result) => [result.step, result]))
  return ordered.flatMap((step) => {
    const result = byStep.get(step)
    return result === undefined ? [] : [result]
  })
}

async function runPlan(args: { plan: CiLocalPlan; limit: number }): Promise<boolean> {
  const { plan, limit } = args
  const started = performance.now()
  const results: StepResult[] = []
  for (const step of plan.prerun) results.push(await runStep(step))
  results.push(...(await runGroups({ groups: plan.groups, limit })))
  const total = performance.now() - started

  const ordered = byPlanOrder(plan, results)
  const widest = Math.max(0, ...ordered.map((result) => seconds(result.ms).length))
  console.log('\n=== ci:local summary')
  for (const result of ordered) {
    const verdict = result.ok ? 'pass' : 'FAIL'
    console.log(
      `${verdict}  ${seconds(result.ms).padStart(widest)}  ${result.step.job}: ${result.step.name}`,
    )
  }
  for (const check of plan.ciOnly) console.log(`CI only  ${check.job}: ${check.reason}`)
  console.log(`total  ${seconds(total).padStart(widest)}`)
  return ordered.every((result) => result.ok)
}

if (import.meta.main) {
  process.chdir(ROOT)
  const flagged = process.argv.map(reachedFromFlag).find((reached) => reached !== undefined)
  if (flagged !== undefined) console.log('ci:local --all: every app counts as reached')
  const plan = ciLocalPlan({
    reached: flagged ?? (await reachedApps()),
    hermesVmDir: join(homedir(), '.hermes-vm'),
    turboEnv: turboEnv(),
  })
  if (!(await runPlan({ plan, limit: CI_LOCAL_CONCURRENCY }))) process.exit(1)
}
