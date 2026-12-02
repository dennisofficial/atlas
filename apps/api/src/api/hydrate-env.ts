import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { config as dotenvxConfig } from '@dotenvx/dotenvx'

export function hydrateEnvFromTierFile(
  args: { cwd?: string } = {},
): Record<string, string | undefined> {
  const hasKey = Object.keys(process.env).some((key) => key.startsWith('DOTENV_PRIVATE_KEY'))
  if (!hasKey) return process.env

  const tier = process.env.APP_TIER ?? 'production'
  const cwd = args.cwd ?? process.cwd()
  const file = tierFilePath({ tier, cwd })
  if (file === undefined) return process.env

  dotenvxConfig({ path: file })
  return process.env
}

function readIfPresent(path: string): string | undefined {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return undefined
  }
}

function tierFilePath(args: { tier: string; cwd: string }): string | undefined {
  const anchoredName = args.tier === 'local' ? '.env.local.enc' : '.env.production.enc'
  const anchored = join(import.meta.dirname, '..', '..', anchoredName)

  const name = `.env.${args.tier}.enc`
  const candidates = [join(args.cwd, name), join(args.cwd, 'apps', 'api', name), anchored]
  return candidates.find((candidate) => readIfPresent(candidate) !== undefined)
}
