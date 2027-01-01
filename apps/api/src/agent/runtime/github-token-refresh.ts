import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'

import type { GithubTokenReader } from '../tokens/github-token-reader'
import { GithubAccessRefusedError } from './github-access-refused'
import type { ShellEnvCell } from './shell-env'

export type GithubTokenRefresher = () => Promise<void>

export const githubTokenRefresher = (args: {
  reader: Pick<GithubTokenReader, 'read'>
  cell: ShellEnvCell
  userId: string
  sessionId: string
  launchDirectory: string
  log?: LogPort | undefined
}): GithubTokenRefresher => {
  return async () => {
    try {
      const refusals = args.cell.refusalCount()
      const token = await args.reader.read({ userId: args.userId })
      if (refusals !== args.cell.refusalCount()) return
      await args.cell.updateToken({
        token,
        launchDirectory: args.launchDirectory,
        signal: new AbortController().signal,
      })
    } catch (error) {
      const refused = error instanceof GithubAccessRefusedError
      if (refused) {
        args.cell.revoke({ reason: error.message, launchDirectory: args.launchDirectory })
      }
      args.log?.error({
        source: 'runtime.github-token',
        message: refused
          ? `the github token for ${args.sessionId} is refused; shells lose it`
          : `reading the github token for ${args.sessionId} failed; shells keep the previous one`,
        ...logFieldsOf({ error }),
      })
    }
  }
}
