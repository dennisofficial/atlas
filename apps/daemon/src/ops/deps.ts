import type { Keeper } from '../keeper/client'
import { localKeeper } from '../keeper/local'
import type { BrowserAccount } from './browser/account'
import type { Confinement } from './browser/jail'
import type { TerminalHub } from './terminal/hub'

export const RG_PATH_ENV = 'ATLAS_RG_PATH'
export const CLOUDFLARED_PATH = '/usr/local/bin/cloudflared'
export const PREVIEW_READY_TIMEOUT_MS = 20_000

export type DaemonOpsDeps = {
  env: Record<string, string | undefined>
  home: string
  keeper?: Keeper | undefined
  terminals?: TerminalHub | undefined
  cloudflaredPath?: string | undefined
  previewReadyTimeoutMs?: number | undefined
  previewHeartbeatMs?: number | undefined
  previewSuspendGapMs?: number | undefined
  previewsFile?: string | undefined
  fileReadDeadlineMs?: number | undefined
  browserActDeadlineMs?: number | undefined
  chromiumPath?: string | undefined
  xvfbPath?: string | undefined
  browserDir?: string | undefined
  browserAccount?: BrowserAccount | undefined
  browserConfinement?: Confinement | undefined
}

export const ripgrepOf = (deps: DaemonOpsDeps): string => deps.env[RG_PATH_ENV] ?? 'rg'

const localKeepers = new WeakMap<DaemonOpsDeps, Keeper>()

export const keeperOf = (deps: DaemonOpsDeps): Keeper => {
  const held = deps.keeper ?? localKeepers.get(deps)
  if (held !== undefined) return held
  const created = localKeeper()
  localKeepers.set(deps, created)
  return created
}
