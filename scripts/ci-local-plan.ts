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

export type LocalStep = {
  job: ECiJob
  name: string
  cwd: string
  command: string
  env?: Record<string, string>
}

export type CiOnlyCheck = { job: ECiJob; reason: string }

export type CiLocalPlan = { steps: LocalStep[]; ciOnly: CiOnlyCheck[] }

const GENERATED_ROUTER = 'packages/api-router/src/generated'

function checkSteps(): LocalStep[] {
  return [
    { job: ECiJob.Check, name: 'lint and format', cwd: '.', command: 'bun run lint' },
    {
      job: ECiJob.Check,
      name: 'build and smoke the sdk',
      cwd: 'packages/sdk',
      command: 'bun run build && bun run smoke',
    },
    {
      job: ECiJob.Check,
      name: 'typecheck (cold)',
      cwd: '.',
      command: 'bun run typecheck --force -- --incremental false',
    },
    {
      job: ECiJob.Check,
      name: 'generated AppRouter matches the routers',
      cwd: '.',
      command: [
        'bun run --cwd apps/api generate:trpc',
        `test -z "$(git status --porcelain ${GENERATED_ROUTER})" || { git --no-pager diff ${GENERATED_ROUTER}; echo "${GENERATED_ROUTER} changed: commit it"; exit 1; }`,
      ].join(' && '),
    },
  ]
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

function binariesSteps(): LocalStep[] {
  return [
    { job: ECiJob.Binaries, name: 'build binary', cwd: '.', command: 'bun run build' },
    {
      job: ECiJob.Binaries,
      name: 'smoke-run the binary',
      cwd: 'apps/tui',
      command: './bin/atlas --version',
    },
  ]
}

function webBuildSteps(): LocalStep[] {
  return [
    {
      job: ECiJob.WebBuild,
      name: 'build the interface',
      cwd: 'apps/web',
      command: 'bun run build',
      env: { NODE_ENV: 'production' },
    },
  ]
}

function docsBuildSteps(): LocalStep[] {
  return [
    {
      job: ECiJob.DocsBuild,
      name: 'build the docs',
      cwd: 'apps/docs',
      command: 'bun run build',
      env: { NODE_ENV: 'production' },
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
}): CiLocalPlan {
  const { reached, hermesVmDir } = args
  const steps = [
    ...checkSteps(),
    ...testSteps(),
    ...(reached.has(EReachApp.Tui) ? binariesSteps() : []),
    ...(reached.has(EReachApp.Web) ? webBuildSteps() : []),
    ...(reached.has(EReachApp.Docs) ? docsBuildSteps() : []),
    ...(reached.has(EReachApp.Mobile) ? mobileHermesSteps(hermesVmDir) : []),
  ]
  const ciOnly = reached.has(EReachApp.Mac)
    ? [{ job: ECiJob.MacAppRehearsal, reason: 'it needs the macOS runner and signing tools' }]
    : []
  return { steps, ciOnly }
}
