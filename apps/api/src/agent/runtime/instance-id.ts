import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'
import type { SandboxProvider, SandboxTarget } from '@dltech/atlas-pods/sandbox/sandbox-provider'

export const instanceIdReaderOf = (args: {
  provider: SandboxProvider
  target: SandboxTarget
  sessionId: string
  log: LogPort | undefined
}): (() => Promise<string | undefined>) => {
  const readOnce = async (): Promise<string | undefined> => {
    try {
      return await args.provider.instanceIdOf({ target: args.target })
    } catch (error) {
      args.log?.warn({
        source: 'runtime.prepare',
        message: `reading the sandbox instance of ${args.sessionId} failed`,
        ...logFieldsOf({ error }),
      })
      return undefined
    }
  }
  return async () => (await readOnce()) ?? (await readOnce())
}
