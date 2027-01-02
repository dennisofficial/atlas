import { randomUUID } from 'node:crypto'

import type { Keeper } from '../../keeper/client'
import type { KeptProcess } from '../../keeper/kept-process'
import { ECaptureKind } from '../../keeper/protocol'
import { EProcessKind, keptOf, metaOf, type TunnelMeta } from '../kept-meta'

const OUTPUT_WINDOW_BYTES = 64 * 1024

export type AdoptedTunnel = { child: KeptProcess; meta: TunnelMeta }

export const spawnTunnel = (args: {
  keeper: Keeper
  binary: string
  env: Record<string, string | undefined>
  token: string
}): Promise<KeptProcess> => {
  const meta: TunnelMeta = { kind: EProcessKind.Tunnel, launchedAt: Date.now() }
  return args.keeper.spawn({
    id: `tunnel:${randomUUID()}`,
    cmd: [args.binary, 'tunnel', '--no-autoupdate', 'run'],
    env: { ...args.env, TUNNEL_TOKEN: args.token },
    capture: { kind: ECaptureKind.Stream, windowBytes: OUTPUT_WINDOW_BYTES, lossless: false },
    meta,
  })
}

export const markTunnelUp = (args: { child: KeptProcess; upAt: string }): void => {
  const meta = metaOf({ process: args.child, kind: EProcessKind.Tunnel })
  if (meta !== undefined) args.child.setMeta({ ...meta, upAt: args.upAt })
}

export const adoptTunnel = (keeper: Keeper): AdoptedTunnel | undefined => {
  const kept = keptOf({ keeper, kind: EProcessKind.Tunnel }).sort(
    (left, right) => right.meta.launchedAt - left.meta.launchedAt,
  )
  const current = kept.find(({ process }) => process.running)
  for (const { process } of kept) {
    if (process !== current?.process) keeper.release(process.id)
  }
  return current === undefined ? undefined : { child: current.process, meta: current.meta }
}
