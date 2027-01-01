import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'

import { runClock, runGh, runGit, type GhRun } from './gh'

export type PublishShell = {
  git(argv: readonly string[]): Promise<GhRun>
  gh(argv: readonly string[]): Promise<GhRun>
  clock(): Promise<GhRun>
}

const CREDENTIAL_HELPER = '!f() { echo username=x-access-token; echo "password=$GH_TOKEN"; }; f'

const CREDENTIAL_ARGV = ['-c', 'credential.helper=', '-c', `credential.helper=${CREDENTIAL_HELPER}`]

const GIT_TIMEOUT_MS = 10 * 60 * 1_000
const API_TIMEOUT_MS = 60_000

export const publishShellOf = (args: {
  ctx: Pick<PluginPodContext, 'call'>
  cwd: string
  signal: AbortSignal
  token: string
}): PublishShell => {
  const { ctx, cwd, signal } = args
  const env = {
    GH_TOKEN: args.token,
    GH_NO_UPDATE_NOTIFIER: '1',
    GH_PROMPT_DISABLED: '1',
    GIT_TERMINAL_PROMPT: '0',
  }
  return {
    git: (argv) =>
      runGit({
        ctx,
        cwd,
        signal,
        env,
        timeoutMs: GIT_TIMEOUT_MS,
        argv: [...CREDENTIAL_ARGV, ...argv],
      }),
    gh: (argv) => runGh({ ctx, cwd, signal, env, timeoutMs: API_TIMEOUT_MS, argv }),
    clock: () => runClock({ ctx, cwd, signal, timeoutMs: API_TIMEOUT_MS }),
  }
}
