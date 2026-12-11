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
      reached: new Set([EReachApp.Tui, EReachApp.Web, EReachApp.Mobile]),
      hermesVmDir: '/vm',
    })
    expect(jobsOf(plan)).toEqual(
      new Set([ECiJob.Check, ECiJob.Test, ECiJob.Binaries, ECiJob.WebBuild, ECiJob.MobileHermes]),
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
  })
})
