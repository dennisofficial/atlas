export enum ECiJob {
  Check = 'check',
  Binaries = 'binaries',
  WebBuild = 'web-build',
  DocsBuild = 'docs-build',
  Test = 'test',
  MobileHermes = 'mobile-hermes',
  MacReach = 'mac-reach',
  MacAppRehearsal = 'mac-app-rehearsal',
}

export enum EReachApp {
  Tui = 'apps/tui',
  Web = 'apps/web',
  Docs = 'apps/docs',
  Mobile = 'apps/mobile',
  Mac = 'apps/mac',
}

export enum ECiGroup {
  Builds = 'builds',
  Tests = 'tests',
  Checks = 'checks',
  Mobile = 'mobile',
}

export type LocalStep = {
  job: ECiJob
  name: string
  cwd: string
  command: string
  env?: Record<string, string>
}

export type LocalGroup = { name: ECiGroup; steps: LocalStep[] }

export type CiOnlyCheck = { job: ECiJob; reason: string }

export type CiLocalPlan = {
  prerun: LocalStep[]
  groups: LocalGroup[]
  ciOnly: CiOnlyCheck[]
}

export const CI_LOCAL_CONCURRENCY = 2

const WEB_PACKAGE = 'web'
const DOCS_PACKAGE = '@dltech/atlas-docs'
const GENERATED_ROUTER = 'packages/api-router/src/generated'

function everyReachApp(): ReadonlySet<EReachApp> {
  return new Set(Object.values(EReachApp))
}

function routerStep(): LocalStep {
  return {
    job: ECiJob.Check,
    name: 'generated AppRouter matches the routers',
    cwd: '.',
    command: [
      'bun run --cwd apps/api generate:trpc',
      `test -z "$(git status --porcelain ${GENERATED_ROUTER})" || { git --no-pager diff ${GENERATED_ROUTER}; echo "${GENERATED_ROUTER} changed: commit it"; exit 1; }`,
    ].join(' && '),
  }
}

function turboFilterStep(args: {
  job: ECiJob
  name: string
  packageName: string
  turboEnv: Record<string, string>
}): LocalStep {
  const { job, name, packageName, turboEnv } = args
  return {
    job,
    name,
    cwd: '.',
    command: `bunx turbo run build --filter ${packageName}`,
    env: { ...turboEnv, NODE_ENV: 'production' },
  }
}

function buildSteps(args: {
  reached: ReadonlySet<EReachApp>
  turboEnv: Record<string, string>
}): LocalStep[] {
  const { reached, turboEnv } = args
  return [
    ...(reached.has(EReachApp.Tui)
      ? [
          {
            job: ECiJob.Binaries,
            name: 'build binary',
            cwd: '.',
            command: 'bun run build',
            env: turboEnv,
          },
          {
            job: ECiJob.Binaries,
            name: 'smoke-run the binary',
            cwd: 'apps/tui',
            command: './bin/atlas --version',
          },
        ]
      : []),
    {
      job: ECiJob.Check,
      name: 'build and smoke the sdk',
      cwd: 'packages/sdk',
      command: 'bun run build && bun run smoke',
    },
    {
      job: ECiJob.Check,
      name: 'typecheck',
      cwd: '.',
      command: 'bun run typecheck',
      env: turboEnv,
    },
    ...(reached.has(EReachApp.Web)
      ? [
          turboFilterStep({
            job: ECiJob.WebBuild,
            name: 'build the interface',
            packageName: WEB_PACKAGE,
            turboEnv,
          }),
        ]
      : []),
    ...(reached.has(EReachApp.Docs)
      ? [
          turboFilterStep({
            job: ECiJob.DocsBuild,
            name: 'build the docs',
            packageName: DOCS_PACKAGE,
            turboEnv,
          }),
        ]
      : []),
  ]
}

function lintSteps(): LocalStep[] {
  return [{ job: ECiJob.Check, name: 'lint and format', cwd: '.', command: 'bun run lint' }]
}

function testSteps(): LocalStep[] {
  return [
    {
      job: ECiJob.Test,
      name: 'test every package',
      cwd: '.',
      command: 'bun scripts/ci-test-shard.ts 1/1',
      env: { BUN_TEST_INCREMENTAL: '1' },
    },
    { job: ECiJob.Test, name: 'test scripts', cwd: '.', command: 'bun test ./scripts' },
    {
      job: ECiJob.Test,
      name: 'test the incremental package itself',
      cwd: 'packages/bun-test-incremental',
      command: 'bun test',
      env: { BUN_TEST_INCREMENTAL: '' },
    },
  ]
}

function mobileHermesSteps(hermesVmDir: string): LocalStep[] {
  const vm = `${hermesVmDir}/hermes`
  return [
    {
      job: ECiJob.MobileHermes,
      name: 'build the Hermes VM once',
      cwd: '.',
      command: `test -x "${vm}" || { command -v cmake >/dev/null && command -v ninja >/dev/null || { echo "the Hermes VM build needs cmake, ninja-build and libicu-dev: install them, then run again"; exit 1; }; } && { test -x "${vm}" || bash apps/mobile/scripts/hermes-check/build-vm.sh "$(bun apps/mobile/scripts/hermes-check/check.ts --hermes-tag)" "${hermesVmDir}"; }`,
    },
    {
      job: ECiJob.MobileHermes,
      name: 'load every route module under Hermes',
      cwd: 'apps/mobile',
      command: `bun scripts/hermes-check/check.ts --vm "${vm}"`,
    },
  ]
}

export function ciLocalPlan(args: {
  reached: ReadonlySet<EReachApp>
  hermesVmDir: string
  turboEnv?: Record<string, string>
}): CiLocalPlan {
  const { reached, hermesVmDir, turboEnv = {} } = args
  const groups: LocalGroup[] = [
    { name: ECiGroup.Builds, steps: buildSteps({ reached, turboEnv }) },
    { name: ECiGroup.Tests, steps: testSteps() },
  ]
  if (reached.has(EReachApp.Mobile)) {
    groups.push({ name: ECiGroup.Mobile, steps: mobileHermesSteps(hermesVmDir) })
  }
  groups.push({ name: ECiGroup.Checks, steps: lintSteps() })
  const ciOnly = reached.has(EReachApp.Mac)
    ? [{ job: ECiJob.MacAppRehearsal, reason: 'it needs the macOS runner and signing tools' }]
    : []
  return { prerun: [routerStep()], groups, ciOnly }
}

export function reachedFromFlag(flag: string): ReadonlySet<EReachApp> | undefined {
  return flag === '--all' ? everyReachApp() : undefined
}
