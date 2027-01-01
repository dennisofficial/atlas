import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'

import type { ExportedEnvSecrets } from './env-secrets'

export type GitIdentity = { name: string; email: string }

export type IdentityLookup = (args: { token: string; signal: AbortSignal }) => Promise<GitIdentity>

const CREDENTIAL_HELPER = '!f() { echo username=x-access-token; echo "password=$GH_TOKEN"; }; f'
// https://git-scm.com/docs/git-credential#IOFMT: a helper that answers quit=1 ends the lookup.
const REFUSAL_HELPER =
  '!f() { test "$1" = get || return 0; echo "$ATLAS_GITHUB_REFUSAL" >&2; echo quit=1; }; f'

const withoutTrailingSlash = (path: string): string => path.replace(/\/$/, '')

export type SigningConfig = {
  keyPath: string
  allowedSignersPath: string
  userName: string
  userEmail: string
}

type GitConfigEntry = readonly [key: string, value: string]

const hasToken = (token: string | null): token is string => token !== null && token !== ''

const githubEntries = (helper: string): GitConfigEntry[] => [
  ['credential.helper', ''],
  ['credential.https://github.com.helper', helper],
  ['url.https://github.com/.insteadOf', 'git@github.com:'],
  ['url.https://github.com/.insteadOf', 'ssh://git@github.com/'],
]

const credentialEntries = (args: {
  githubToken: string | null
  refusal: string | undefined
}): GitConfigEntry[] => {
  if (hasToken(args.githubToken)) return githubEntries(CREDENTIAL_HELPER)
  return args.refusal === undefined ? [] : githubEntries(REFUSAL_HELPER)
}

const identityEntries = (args: {
  identity: GitIdentity | null
  signing: SigningConfig | null
}): GitConfigEntry[] => {
  if (args.signing !== null) {
    return [
      ['user.name', args.signing.userName],
      ['user.email', args.signing.userEmail],
    ]
  }
  if (args.identity === null) return []
  return [
    ['user.name', args.identity.name],
    ['user.email', args.identity.email],
  ]
}

const signingEntries = (signing: SigningConfig | null): GitConfigEntry[] =>
  signing === null
    ? []
    : [
        ['gpg.format', 'ssh'],
        ['user.signingkey', signing.keyPath],
        ['commit.gpgsign', 'true'],
        ['tag.gpgsign', 'true'],
        ['gpg.ssh.allowedSignersFile', signing.allowedSignersPath],
      ]

export const shellEnvOf = (args: {
  githubToken: string | null
  identity: GitIdentity | null
  signing: SigningConfig | null
  launchDirectory: string
  refusal?: string | undefined
}): Record<string, string> => {
  const { githubToken, identity, signing, refusal } = args
  if (!hasToken(githubToken) && signing === null && refusal === undefined) return {}
  const worktree = withoutTrailingSlash(args.launchDirectory)
  const config: GitConfigEntry[] = [
    ['safe.directory', worktree],
    ['safe.directory', `${worktree}/*`],
    ...credentialEntries({ githubToken, refusal }),
    ...identityEntries({ identity, signing }),
    ...signingEntries(signing),
  ]
  return {
    ...(hasToken(githubToken) ? { GH_TOKEN: githubToken } : {}),
    ...(refusal === undefined ? {} : { ATLAS_GITHUB_REFUSAL: refusal }),
    GIT_CONFIG_COUNT: String(config.length),
    ...Object.fromEntries(
      config.flatMap(([key, value], index) => [
        [`GIT_CONFIG_KEY_${index}`, key],
        [`GIT_CONFIG_VALUE_${index}`, value],
      ]),
    ),
  }
}

export class ShellEnvCell {
  private env: Record<string, string> = {}
  private secretEnv: Record<string, string> = {}
  private token: string | null = null
  private signing: SigningConfig | null = null
  private launchDirectory: string | null = null
  private signingKnown = false
  private stale = false
  private identity: GitIdentity | null = null
  private refused: string | undefined
  private refusals = 0

  constructor(
    private readonly args: {
      identityOf: IdentityLookup
      log?: LogPort | undefined
    },
  ) {}

  current(): Record<string, string> {
    return { ...this.secretEnv, ...this.env }
  }

  setSecrets(secrets: ExportedEnvSecrets): void {
    this.secretEnv = secrets.env
  }

  async refresh(args: {
    token: string | null
    signing: SigningConfig | null
    launchDirectory: string
    signal: AbortSignal
  }): Promise<void> {
    const { token, signing, launchDirectory, signal } = args
    this.token = token
    this.signing = signing
    this.signingKnown = true
    this.stale = false
    this.refused = undefined
    this.launchDirectory = launchDirectory
    this.env = shellEnvOf({ githubToken: token, identity: null, signing, launchDirectory })
    if (!hasToken(token) || signing !== null) return
    const refusals = this.refusals
    try {
      const identity = await this.args.identityOf({ token, signal })
      this.identity = identity
      if (refusals !== this.refusals) return
      this.env = shellEnvOf({ githubToken: token, identity, signing, launchDirectory })
    } catch (error) {
      this.args.log?.error({
        source: 'runtime.shell-env',
        message: 'github identity lookup failed; shells get the token but no git identity',
        ...logFieldsOf({ error }),
      })
    }
  }

  refusal(): string | undefined {
    return this.refused
  }

  refusalCount(): number {
    return this.refusals
  }

  revoke(args: { reason: string; launchDirectory: string }): void {
    this.refusals += 1
    this.token = null
    this.refused = args.reason
    this.launchDirectory = args.launchDirectory
    this.env = shellEnvOf({
      githubToken: null,
      identity: this.identity,
      signing: this.signing,
      launchDirectory: args.launchDirectory,
      refusal: args.reason,
    })
  }

  hasSigning(): boolean {
    return this.signingKnown
  }

  setSigning(signing: SigningConfig | null): void {
    this.signing = signing
    this.signingKnown = true
    this.stale = true
  }

  async updateToken(args: {
    token: string | null
    launchDirectory: string
    signal: AbortSignal
  }): Promise<void> {
    if (!this.stale && args.token === this.token && this.launchDirectory !== null) return
    await this.refresh({
      token: args.token,
      signing: this.signing,
      launchDirectory: args.launchDirectory,
      signal: args.signal,
    })
  }
}
