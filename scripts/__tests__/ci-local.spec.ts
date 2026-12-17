import { describe, expect, it } from 'bun:test'
import { join } from 'node:path'

import {
  CI_LOCAL_CONCURRENCY,
  ciLocalPlan,
  ECiJob,
  EReachApp,
  reachedFromFlag,
} from '../ci-local-plan'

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

const planOf = (reached: ReadonlySet<EReachApp>) =>
  ciLocalPlan({ reached, hermesVmDir: '/vm', turboEnv: {} })

const allSteps = (plan: ReturnType<typeof ciLocalPlan>) => [
  ...plan.prerun,
  ...plan.groups.flatMap((group) => group.steps),
]

const jobsOf = (plan: ReturnType<typeof ciLocalPlan>) =>
  new Set(allSteps(plan).map((step) => step.job))

const runCommands = (root: unknown): string[] => {
  const steps = readAt({ root, path: ['steps'] })
  if (!Array.isArray(steps)) return []
  return steps.flatMap((step) => (typeof step.run === 'string' ? [step.run] : []))
}

describe('ci:local plan', () => {
  it('knows every job the required ci check needs', () => {
    const needs = readAt({ root: workflow, path: ['jobs', 'ci', 'needs'] })
    if (!Array.isArray(needs)) throw new Error('the ci job has no needs list')
    const needed: unknown[] = needs
    expect(new Set<unknown>(Object.values(ECiJob))).toEqual(new Set(needed))
  })

  it('always runs check and test, and no app build when no app is reached', () => {
    const plan = planOf(new Set())
    expect(jobsOf(plan)).toEqual(new Set([ECiJob.Check, ECiJob.Test]))
    expect(plan.ciOnly).toEqual([])
  })

  it('runs each app job only when its app is reached', () => {
    const plan = planOf(new Set([EReachApp.Tui, EReachApp.Web, EReachApp.Docs, EReachApp.Mobile]))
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

  it('treats every app as reached under --all', () => {
    const reached = reachedFromFlag('--all')
    if (reached === undefined) throw new Error('--all is not a reach flag')
    expect(reached).toEqual(new Set(Object.values(EReachApp)))
    expect(reachedFromFlag('--verbose')).toBeUndefined()
    const everyJob = Object.values(ECiJob).filter(
      (job) => job !== ECiJob.MacReach && job !== ECiJob.MacAppRehearsal,
    )
    expect(jobsOf(planOf(reached))).toEqual(new Set(everyJob))
  })

  it('checks the generated router first, alone, before any lane writes the tree', () => {
    const plan = planOf(new Set([EReachApp.Tui, EReachApp.Web, EReachApp.Docs]))
    expect(plan.prerun.map((step) => step.job)).toEqual([ECiJob.Check])
    expect(plan.prerun[0]?.command).toContain('generate:trpc')
    expect(allSteps(plan).filter((step) => step.command.includes('generate:trpc'))).toHaveLength(1)
  })

  it('keeps the compile order inside the builds lane', () => {
    const plan = planOf(new Set([EReachApp.Tui, EReachApp.Web, EReachApp.Docs]))
    const builds = plan.groups.find((group) => group.name === 'builds')
    if (builds === undefined) throw new Error('no builds lane')
    expect(builds.steps.map((step) => step.name)).toEqual([
      'build binary',
      'smoke-run the binary',
      'build and smoke the sdk',
      'typecheck',
      'build the interface',
      'build the docs',
    ])
  })

  it('runs at most two lanes at once', () => {
    expect(CI_LOCAL_CONCURRENCY).toBe(2)
    expect(planOf(new Set()).groups.length).toBeGreaterThanOrEqual(CI_LOCAL_CONCURRENCY)
  })

  it('hands the turbo remote cache to every turbo step only when a token is present', () => {
    const cold = planOf(new Set([EReachApp.Tui, EReachApp.Web, EReachApp.Docs]))
    expect(
      cold.groups
        .flatMap((group) => group.steps)
        .every((step) => step.env?.TURBO_TOKEN === undefined),
    ).toBe(true)

    const warm = ciLocalPlan({
      reached: new Set([EReachApp.Tui, EReachApp.Web, EReachApp.Docs]),
      hermesVmDir: '/vm',
      turboEnv: { TURBO_TOKEN: 'token', TURBO_TEAM: 'comp-ai' },
    })
    const turboSteps = allSteps(warm).filter((step) => step.env?.TURBO_TOKEN !== undefined)
    expect(turboSteps.map((step) => step.name)).toEqual([
      'build binary',
      'typecheck',
      'build the interface',
      'build the docs',
    ])
    for (const step of turboSteps) {
      expect(step.env).toEqual(
        expect.objectContaining({ TURBO_TOKEN: 'token', TURBO_TEAM: 'comp-ai' }),
      )
    }
  })

  it('runs the same commands as the ci workflow', () => {
    const plan = planOf(new Set(Object.values(EReachApp)))
    const commands = allSteps(plan).map((step) => step.command)
    expect(commands).toContain('bun run lint')
    expect(commands).toContain('bun run typecheck')
    expect(commands).toContain('bun scripts/ci-test-shard.ts 1/1')
    expect(commands).toContain('bun test ./scripts')
    expect(commands).toContain('bun run build')
    expect(commands).toContain('bun run build && bun run smoke')
    expect(commands.some((command) => command.includes('hermes-check/check.ts --vm'))).toBe(true)

    const checkRuns = runCommands(readAt({ root: workflow, path: ['jobs', 'check'] }))
    for (const command of ['bun run lint', 'bun run typecheck', 'bun run build && bun run smoke']) {
      expect(checkRuns).toContain(command)
      expect(commands).toContain(command)
    }
  })

  it('builds the web and docs apps through turbo under their manifest names', async () => {
    const plan = planOf(new Set([EReachApp.Web, EReachApp.Docs]))
    const web = plan.groups
      .flatMap((group) => group.steps)
      .find((step) => step.job === ECiJob.WebBuild)
    const docs = plan.groups
      .flatMap((group) => group.steps)
      .find((step) => step.job === ECiJob.DocsBuild)
    const webManifest: unknown = await Bun.file(
      join(import.meta.dirname, '../../apps/web/package.json'),
    ).json()
    const docsManifest: unknown = await Bun.file(
      join(import.meta.dirname, '../../apps/docs/package.json'),
    ).json()
    expect(web?.command).toBe(
      `bunx turbo run build --filter ${readAt({ root: webManifest, path: ['name'] })}`,
    )
    expect(docs?.command).toBe(
      `bunx turbo run build --filter ${readAt({ root: docsManifest, path: ['name'] })}`,
    )
    expect(web?.env?.NODE_ENV).toBe('production')
    expect(docs?.env?.NODE_ENV).toBe('production')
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
    const plan = planOf(new Set([EReachApp.Mac]))
    expect(plan.ciOnly.map((check) => check.job)).toEqual([ECiJob.MacAppRehearsal])
  })
})
