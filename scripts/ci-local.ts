import { homedir } from 'node:os'
import { join } from 'node:path'

import { affectedApps } from '../packages/core/src/version/release-affected'

import { type CiLocalPlan, ciLocalPlan, EReachApp, type LocalStep } from './ci-local-plan'
import { nonEmptyLines, run, workspaceManifests } from './workspace-manifests'

const ROOT = join(import.meta.dirname, '..')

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

async function runStep(step: LocalStep): Promise<boolean> {
  console.log(`\n=== ${step.job}: ${step.name}\n$ ${step.command}`)
  const child = Bun.spawn({
    cmd: ['sh', '-c', step.command],
    cwd: join(ROOT, step.cwd),
    env: { ...process.env, ...step.env },
    stdout: 'inherit',
    stderr: 'inherit',
  })
  return (await child.exited) === 0
}

async function runPlan(plan: CiLocalPlan): Promise<boolean> {
  const failed: LocalStep[] = []
  for (const step of plan.steps) {
    if (!(await runStep(step))) failed.push(step)
  }
  console.log('\n=== ci:local summary')
  for (const step of plan.steps) {
    console.log(`${failed.includes(step) ? 'FAIL' : 'pass'}  ${step.job}: ${step.name}`)
  }
  for (const check of plan.ciOnly) console.log(`CI only  ${check.job}: ${check.reason}`)
  return failed.length === 0
}

if (import.meta.main) {
  process.chdir(ROOT)
  const plan = ciLocalPlan({
    reached: await reachedApps(),
    hermesVmDir: join(homedir(), '.hermes-vm'),
  })
  if (!(await runPlan(plan))) process.exit(1)
}
