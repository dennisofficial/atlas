import { EPublisher, githubRepoOfRemoteUrl, type PromptFragment } from '@dltech/atlas-core'
import type { GithubBot, GithubBotAccess } from '@dltech/atlas-github'
import { BotPublishingFragment, githubIdentityLookup } from '@dltech/atlas-plugin-github/pod'
import type { PodBot } from '@dltech/atlas-plugin-sdk'

import type { AgentHostConfig, WorkspaceConfig } from '../config/agent-host-config'
import type { EnvSecretsSource } from '../config/env-secrets'
import type { GithubTokenReader } from '../tokens/github-token-reader'
import type { SigningKeyReader } from '../tokens/signing-key-reader'
import { GithubAccessRefusedError } from './github-access-refused'
import type { IdentityLookup } from './shell-env'

const UNAVAILABLE = 'The Atlas bot is not available on this server, so this session cannot publish.'
const WITHHELD_SECRETS: readonly string[] = ['GH_TOKEN', 'GITHUB_TOKEN']

export type Publishing = {
  github: Pick<GithubTokenReader, 'read'>
  identityOf: IdentityLookup
  signingKey: Pick<SigningKeyReader, 'read'> | undefined
  envSecrets: EnvSecretsSource | undefined
  prompts: readonly PromptFragment[]
  bot?: PodBot | undefined
}

type PublishingArgs = {
  config: Pick<AgentHostConfig, 'publisher' | 'userId' | 'workspace'>
  bot: GithubBot | undefined
  github: Pick<GithubTokenReader, 'read'>
  signingKey: Pick<SigningKeyReader, 'read'> | undefined
  envSecrets: EnvSecretsSource | undefined
  githubFetch?: typeof fetch | undefined
  onRefused?: ((reason: string) => void) | undefined
}

const reposOf = (workspace: WorkspaceConfig): string[] => {
  const primary = workspace.remoteUrl === null ? null : githubRepoOfRemoteUrl(workspace.remoteUrl)
  const additional = workspace.additionalRepos.map(({ repo }) => repo)
  return primary === null ? additional : [primary, ...additional]
}

const withoutGithubTokens = (source: EnvSecretsSource): EnvSecretsSource => ({
  read: async (ask) => {
    const exported = await source.read(ask)
    const kept = Object.entries(exported.env).filter(([name]) => !WITHHELD_SECRETS.includes(name))
    return {
      env: Object.fromEntries(kept),
      names: exported.names.filter((name) => !WITHHELD_SECRETS.includes(name)),
    }
  },
})

const botPublishingOf = (args: PublishingArgs): Publishing => {
  const { userId } = args.config
  const repos = reposOf(args.config.workspace)
  const botOrThrow = (): GithubBot => {
    if (args.bot === undefined) throw new Error(UNAVAILABLE)
    return args.bot
  }
  const accessTo = (ask: { repos: readonly string[]; fresh?: boolean }): Promise<GithubBotAccess> =>
    botOrThrow().access({
      userId,
      userToken: () => args.github.read({ userId }),
      repos: ask.repos,
      fresh: ask.fresh,
    })
  let releasedUntil: number | undefined
  const expiredDuringOutage = (failure: unknown): never => {
    if (releasedUntil === undefined || releasedUntil > Date.now()) throw failure
    const why = failure instanceof Error ? failure.message : String(failure)
    throw new GithubAccessRefusedError(
      `The Atlas bot token expired and GitHub could not renew it: ${why}`,
    )
  }
  return {
    github: {
      read: async () => {
        if (repos.length === 0) return null
        const access = await accessTo({ repos }).catch(expiredDuringOutage)
        if (!access.ok) throw new GithubAccessRefusedError(access.reason)
        await botOrThrow().identity({ token: access.token })
        releasedUntil = access.expiresAt
        return access.token
      },
    },
    identityOf: async ({ token }) => await botOrThrow().identity({ token }),
    signingKey: undefined,
    envSecrets: args.envSecrets === undefined ? undefined : withoutGithubTokens(args.envSecrets),
    prompts: [new BotPublishingFragment()],
    bot: {
      access: async ({ repo }) => {
        if (args.bot === undefined) return { ok: false, reason: UNAVAILABLE }
        const access = await accessTo({ repos: [repo], fresh: true })
        if (!access.ok) {
          args.onRefused?.(access.reason)
          return access
        }
        return { ok: true, token: access.token, permissions: access.permissions }
      },
    },
  }
}

export const publishingOf = (args: PublishingArgs): Publishing => {
  if (args.config.publisher === EPublisher.AtlasBot) return botPublishingOf(args)
  return {
    github: args.github,
    identityOf: githubIdentityLookup({ fetch: args.githubFetch }),
    signingKey: args.signingKey,
    envSecrets: args.envSecrets,
    prompts: [],
  }
}
