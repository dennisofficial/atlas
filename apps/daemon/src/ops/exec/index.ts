import { join } from 'node:path'

import type { ExecOp } from '@dltech/atlas-protocol'
import { type CallContext, type DaemonGroupFactory, defineOp } from '@dltech/atlas-protocol/engine'

import { DISK_RESERVE_FILE } from '../../disk-store'
import { ECaptureKind, type KeeperCapture } from '../../keeper/protocol'
import { keeperOf, type DaemonOpsDeps } from '../deps'
import { EProcessKind, execProcessId, keptOf, metaOf, type ExecMeta } from '../kept-meta'
import { commandNameOf } from '../oom/recorder'
import { shellsRegistryOf } from '../shells/registry'
import { backgroundedResult, followExec, noOutputStore } from './follow'

const FOREGROUND_LIVE_BYTES = 1024 * 1024
const FOREGROUND_TAIL_BYTES = 128 * 1024

const captureOf = (args: { op: ExecOp; ctx: CallContext; home: string }): KeeperCapture => {
  const { op, ctx } = args
  const path = ctx.durable?.outputFile
  if (path === undefined) throw noOutputStore()
  const file = {
    kind: ECaptureKind.File as const,
    path,
    reservePath: join(args.home, DISK_RESERVE_FILE),
  }
  if (op.outputLimitBytes !== undefined) {
    return { ...file, limitBytes: op.outputLimitBytes, killWhenFull: true }
  }
  if (op.deadlineMs === undefined || op.shellId === undefined) return file
  return { ...file, limitBytes: FOREGROUND_LIVE_BYTES, tailBytes: FOREGROUND_TAIL_BYTES }
}

export const execGroup =
  (deps: DaemonOpsDeps): DaemonGroupFactory =>
  () => {
    const registry = shellsRegistryOf(deps)
    const keeper = keeperOf(deps)
    const resumed = new Set<string>()

    return {
      name: 'exec',
      ops: [
        defineOp({
          op: 'exec',
          run: async ({ op, ctx }) => {
            const meta: ExecMeta = {
              kind: EProcessKind.Exec,
              key: ctx.key,
              command: commandNameOf(op.argv),
              ...(op.deadlineMs === undefined || op.shellId === undefined
                ? {}
                : { deadlineAt: Date.now() + op.deadlineMs }),
              ...(op.timeoutMs === undefined ? {} : { timeoutAt: Date.now() + op.timeoutMs }),
            }
            const process = await keeper.spawn({
              id: execProcessId(ctx.key),
              cmd: op.argv,
              cwd: op.cwd,
              env: { ...deps.env, ...op.env },
              capture: captureOf({ op, ctx, home: deps.home }),
              meta,
            })
            return followExec({ deps, registry, op, ctx, process, meta })
          },
          resume: async ({ op, ctx }) => {
            const process = keeper.find(execProcessId(ctx.key))
            if (process === undefined) return null
            resumed.add(process.id)
            const shell = metaOf({ process, kind: EProcessKind.Shell })
            if (shell !== undefined) return backgroundedResult({ ctx, shellId: shell.shellId })
            const meta = metaOf({ process, kind: EProcessKind.Exec })
            if (meta === undefined) return null
            return followExec({ deps, registry, op, ctx, process, meta })
          },
        }),
        defineOp({
          op: 'exec.background',
          run: ({ op }) => registry.adopt({ execKey: op.execKey, shellId: op.shellId }),
        }),
      ],
      resumed: () => {
        for (const { process } of keptOf({ keeper, kind: EProcessKind.Exec })) {
          if (!resumed.has(process.id)) keeper.release(process.id)
        }
      },
      detach: async () => undefined,
    }
  }
