import { describe, expect, it } from 'bun:test'
import { join } from 'node:path'

import { ciLocalPlan, ECiJob, EReachApp } from '../ci-local-plan'

const workflow: unknown = Bun.YAML.parse(
  await Bun.file(join(import.meta.dirname, '../../.github/workflows/ci.yml')).text(),
)

const readAt = (args: { root: unknown; path: string[] }): unknown => {
  let value = args.root
  for (const key of args.path) {
    if (typeof value !== 'object' || value === null) return undefined
    value = Reflect.get(value, key)
  }
  return value
}

const jobsOf = (plan: ReturnType<typeof ciLocalPlan>) => new Set(plan.steps.map((step) => step.job))

describe('ci:local plan', () => {
  it('knows every job the required ci check needs', () => {
    const needs = readAt({ root: workflow, path: ['jobs', 'ci', 'needs'] })
    if (!Array.isArray(needs)) throw new Error('the ci job has no needs list')
    const needed: unknown[] = needs
    expect(new Set<unknown>(Object.values(ECiJob))).toEqual(new Set(needed))
  })

  it('always runs check and test, and no app build when no app is reached', () => {
    const plan = ciLocalPlan({ reached: new Set(), hermesVmDir: '/vm' })
    expect(jobsOf(plan)).toEqual(new Set([ECiJob.Check, ECiJob.Test]))
    expect(plan.ciOnly).toEqual([])
  })

  it('runs each app job only when its app is reached', () => {
    const plan = ciLocalPlan({
      reached: new Set([EReachApp.Tui, EReachApp.Web, EReachApp.Docs, EReachApp.Mobile]),
      hermesVmDir: '/vm',
    })
    expect(jobsOf(plan)).toEqual(
      new Set([
        ECiJob.Check,
        ECiJob.Test,
        ECiJob.Binaries,
        ECiJob.WebBuild,
        ECiJob.DocsBuild,
        ECiJob.MobileHermes,
      ]),
    )
  })

  it('builds the docs only when the docs app is reached', () => {
    const plan = ciLocalPlan({ reached: new Set([EReachApp.Docs]), hermesVmDir: '/vm' })
    expect(plan.steps.filter((step) => step.job === ECiJob.DocsBuild)).toEqual([
      expect.objectContaining({ cwd: 'apps/docs', command: 'bun run build' }),
    ])
  })

  it('deploys verified docs only on pushes to main that reach the site', () => {
    const job = readAt({ root: workflow, path: ['jobs', 'docs-build'] })
    expect(readAt({ root: job, path: ['if'] })).toBeUndefined()
    const steps = readAt({ root: job, path: ['steps'] })
    if (!Array.isArray(steps)) throw new Error('no docs build steps')
    const build = steps.findIndex((step) => step.run === 'bun run --cwd apps/docs build')
    const deploy = steps.findIndex((step) => step.run?.includes('bun run --cwd apps/docs deploy'))
    expect(build).toBeGreaterThan(-1)
    expect(deploy).toBeGreaterThan(build)
    expect(steps[deploy].if).toBe(
      "github.event_name == 'push' && github.ref == 'refs/heads/main' && steps.reach.outputs.run == 'true'",
    )
  })

  it('names the mac rehearsal as CI only when the mac app is reached', () => {
    const plan = ciLocalPlan({ reached: new Set([EReachApp.Mac]), hermesVmDir: '/vm' })
    expect(plan.ciOnly.map((check) => check.job)).toEqual([ECiJob.MacAppRehearsal])
  })

  it('runs the same commands as the ci workflow', () => {
    const plan = ciLocalPlan({ reached: new Set(Object.values(EReachApp)), hermesVmDir: '/vm' })
    const commands = plan.steps.map((step) => step.command)
    expect(commands).toContain('bun run lint')
    expect(commands.some((command) => command.startsWith('bun run typecheck'))).toBe(true)
    expect(commands.some((command) => command.includes('generate:trpc'))).toBe(true)
    expect(commands).toContain('bun scripts/ci-test-shard.ts 1/1')
    expect(commands).toContain('bun test ./scripts')
    expect(commands).toContain('bun run build')
    expect(commands).toContain('bun run build && bun run smoke')
    expect(commands.some((command) => command.includes('hermes-check/check.ts --vm'))).toBe(true)
    expect(
      plan.steps.filter((step) => step.job === ECiJob.DocsBuild).map((step) => step.cwd),
    ).toEqual(['apps/docs'])
  })
})
