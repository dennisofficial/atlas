export type AdditionalRepo = { path: string; repo: string; base: string | null }

const entryOf = ({ path, repo, base }: AdditionalRepo): string =>
  base === null ? `${path} (${repo})` : `${path} (${repo}, base branch ${base})`

export const additionalReposLine = (repos: readonly AdditionalRepo[]): string | undefined => {
  if (repos.length === 0) return undefined
  return [
    `This project also clones additional repositories beside the project directory: ${repos.map(entryOf).join('; ')}.`,
    'Reach them with absolute paths. Their AGENTS.md files load when a tool touches a file inside them.',
  ].join(' ')
}
