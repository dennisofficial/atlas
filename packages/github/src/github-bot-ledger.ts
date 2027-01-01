const REFUSAL_RETENTION_MS = 60 * 60 * 1_000

export enum EGithubBotRefusal {
  Connection = 'connection',
  Credential = 'credential',
  Repository = 'repository',
}

export type GithubBotRefusal =
  | { kind: EGithubBotRefusal.Connection }
  | { kind: EGithubBotRefusal.Credential; credential: string }
  | { kind: EGithubBotRefusal.Repository; repo: string }

export type GithubBotReleasedRepo = { id: number; names: readonly string[] }

export type GithubBotRelease = {
  token: string
  userId: string
  credential: string
  repos: readonly GithubBotReleasedRepo[]
  expiresAt: number
}

type Held = GithubBotRelease & { revoked: boolean }

type Refused = {
  sequence: number
  at: number
  userId: string
  why: string
  covers: (release: GithubBotRelease) => boolean
}

export class GithubBotLedger {
  private sequence = 0
  private readonly releases = new Map<string, Held>()
  private refusals: Refused[] = []

  mark(userId: string): number {
    return this.refusals.findLast((refused) => refused.userId === userId)?.sequence ?? 0
  }

  release(release: GithubBotRelease): void {
    for (const [token, held] of this.releases) {
      if (held.expiresAt <= Date.now()) this.releases.delete(token)
    }
    this.releases.set(release.token, { ...release, revoked: false })
  }

  refuse(args: { userId: string; refusal: GithubBotRefusal; why: string }): string[] {
    const covers = this.coverageOf(args)
    this.sequence += 1
    this.refusals = this.refusals.filter(({ at }) => Date.now() - at < REFUSAL_RETENTION_MS)
    this.refusals.push({
      sequence: this.sequence,
      at: Date.now(),
      userId: args.userId,
      why: args.why,
      covers,
    })
    return [...this.releases.values()].filter(covers).map(({ token }) => token)
  }

  overtaken(args: { since: number; token: string }): string | undefined {
    const release = this.releases.get(args.token)
    if (release === undefined) return undefined
    return this.refusals.find((refused) => refused.sequence > args.since && refused.covers(release))
      ?.why
  }

  claim(tokens: readonly string[]): string[] {
    return tokens.filter((token) => {
      const held = this.releases.get(token)
      if (held === undefined || held.revoked || held.expiresAt <= Date.now()) return false
      held.revoked = true
      return true
    })
  }

  private coverageOf(args: {
    userId: string
    refusal: GithubBotRefusal
  }): (release: GithubBotRelease) => boolean {
    const { userId, refusal } = args
    if (refusal.kind === EGithubBotRefusal.Connection) {
      return (release) => release.userId === userId
    }
    if (refusal.kind === EGithubBotRefusal.Credential) {
      return (release) => release.userId === userId && release.credential === refusal.credential
    }
    const ids = new Set(
      [...this.releases.values()]
        .flatMap(({ repos }) => repos)
        .filter(({ names }) => names.includes(refusal.repo))
        .map(({ id }) => id),
    )
    return (release) =>
      release.userId === userId &&
      release.repos.some(({ id, names }) => ids.has(id) || names.includes(refusal.repo))
  }
}
