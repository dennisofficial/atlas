import { AgentHostEnvError, type AgentHostEnv, readAgentHostEnv } from '../agent'

const EX_CONFIG = 78

const hostEnvOrExit = (source: Record<string, string | undefined>): AgentHostEnv => {
  try {
    return readAgentHostEnv(source)
  } catch (error) {
    if (!(error instanceof AgentHostEnvError)) throw error
    console.error(error.message)
    process.exit(EX_CONFIG)
  }
}

export const bootableHostEnv = async (
  source: Record<string, string | undefined>,
): Promise<AgentHostEnv> => {
  const env = hostEnvOrExit(source)
  if (await Bun.file(env.daemonBundlePath).exists()) return env
  console.error(`api refuses to start; daemon bundle not found at ${env.daemonBundlePath}`)
  process.exit(EX_CONFIG)
}
