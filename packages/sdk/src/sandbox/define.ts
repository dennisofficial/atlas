import type {
  SandboxConnection,
  SandboxEnvironment,
  SandboxJson,
  SandboxProvider,
  SandboxProviderDefinition,
  SandboxProviderImplementation,
} from './types'

export type SandboxDefinitionOptions<EnvironmentOptions extends object> = EnvironmentOptions & {
  /** Stop compute after the session is idle for this long. `false` never stops it. */
  readonly idleTimeoutMs?: number | false | undefined
  /** Runs once per sandbox after `prepare`, against a live connection. */
  readonly prepare?: ((sandbox: SandboxConnection) => void | Promise<void>) | undefined
}

const DEFAULT_IDLE_TIMEOUT_MS = 5 * 60_000

const idleTimeoutOf = (providerName: string, value: unknown): number | false => {
  if (value === undefined) return DEFAULT_IDLE_TIMEOUT_MS
  if (value === false || (typeof value === 'number' && Number.isFinite(value) && value >= 0)) {
    return value
  }
  throw new Error(
    `Sandbox provider "${providerName}" received idleTimeoutMs ${String(value)}. Pass a non-negative number of milliseconds, 0 to stop as soon as the session goes idle, or false to never stop it.`,
  )
}

/**
 * Define a sandbox provider the same way as eve's `defineSandboxProvider`, so one definition runs in
 * both SDKs.
 */
export const defineSandboxProvider = <
  EnvironmentOptions extends object = object,
  OpenOptions extends object | undefined = undefined,
  Artifact extends SandboxJson = SandboxJson,
  State extends SandboxJson = SandboxJson,
  Extensions extends object = object,
>(
  definition: SandboxProviderDefinition<
    EnvironmentOptions,
    OpenOptions,
    Artifact,
    State,
    Extensions
  >,
): SandboxProvider<SandboxDefinitionOptions<EnvironmentOptions>> => {
  const stateProtocolVersion = definition.stateProtocolVersion ?? 1
  return {
    name: definition.name,
    environment(options?: SandboxDefinitionOptions<EnvironmentOptions>): SandboxEnvironment {
      const { idleTimeoutMs, prepare, ...environmentOptions } = options ?? {}
      const implementation = definition.environment(
        environmentOptions as EnvironmentOptions,
      ) as unknown as SandboxProviderImplementation
      return {
        name: definition.name,
        stateProtocolVersion,
        idleTimeoutMs: idleTimeoutOf(definition.name, idleTimeoutMs),
        ...(prepare === undefined ? {} : { prepare }),
        implementation,
      }
    },
  }
}

export const isSandboxEnvironment = (
  value: SandboxProvider | SandboxEnvironment,
): value is SandboxEnvironment => 'implementation' in value
