import { CallFailureError, ECallFailure, type McpSpawnOp } from '@dltech/atlas-protocol'
import {
  type CallContext,
  type DaemonGroup,
  type DaemonGroupFactory,
  type GroupContext,
  defineOp,
} from '@dltech/atlas-protocol/engine'

import { MISE_DATA_DIR_ENV } from '../../child-env'
import { ECaptureKind } from '../../keeper/protocol'
import { keeperOf, type DaemonOpsDeps } from '../deps'
import { EProcessKind, keptOf, mcpProcessId, type McpMeta } from '../kept-meta'
import { cancelLineOf, requestLineOf, requestSettlement } from './requests'
import { followServer, type McpServer } from './server'

const WINDOW_BYTES = 4 * 1024 * 1024

const scrubEnv = (args: {
  base: Record<string, string | undefined>
  extra: Record<string, string> | undefined
}): Record<string, string> => {
  const dataDir = args.base[MISE_DATA_DIR_ENV]
  return {
    ...(args.base['PATH'] !== undefined ? { PATH: args.base['PATH'] } : {}),
    ...(args.base['HOME'] !== undefined ? { HOME: args.base['HOME'] } : {}),
    // a shim on that PATH resolves the server's tools from this env alone: the daemon drops the
    // shim's cached resolution, so without the data dir the shim finds no installed tool
    ...(dataDir === undefined ? {} : { [MISE_DATA_DIR_ENV]: dataDir }),
    ...(args.extra ?? {}),
  }
}

const isAttachable = (args: { held: McpServer; specHash: string | undefined }): boolean =>
  args.held.ended === null && args.specHash !== undefined && args.held.specHash === args.specHash

const notRunning = (serverId: string): CallFailureError =>
  new CallFailureError({
    code: ECallFailure.NotFound,
    message: `the mcp server '${serverId}' is not running`,
  })

const serverOf = (servers: Map<string, McpServer>, serverId: string): McpServer => {
  const server = servers.get(serverId)
  if (server === undefined) {
    throw new CallFailureError({
      code: ECallFailure.NotFound,
      message: `unknown mcp server '${serverId}'`,
    })
  }
  return server
}

const attachedTo = (server: McpServer) => ({
  serverId: server.serverId,
  pid: server.child.pid,
  attached: true,
  seq: server.seq,
})

export const mcpGroup =
  (deps: DaemonOpsDeps): DaemonGroupFactory =>
  (ctx: GroupContext): DaemonGroup => {
    const keeper = keeperOf(deps)
    const servers = new Map<string, McpServer>()
    const spawning = new Map<string, Promise<unknown>>()
    const publish: GroupContext['publish'] = (event) => ctx.publish(event)

    for (const { process, meta } of keptOf({ keeper, kind: EProcessKind.Mcp })) {
      servers.set(meta.serverId, followServer({ child: process, meta, publish }))
    }
    let unannounced = [...servers.values()]

    const announceEnded = (): void => {
      for (const { serverId, ended } of unannounced) {
        if (ended !== null && servers.has(serverId)) {
          publish({ type: 'mcp.exited', serverId, ...ended })
        }
      }
      unannounced = []
    }

    const release = (server: McpServer): void => {
      const id = mcpProcessId(server.serverId)
      if (keeper.find(id) === server.child) keeper.release(id)
    }

    const drop = async (server: McpServer): Promise<void> => {
      servers.delete(server.serverId)
      server.child.kill()
      await server.closed.catch(() => undefined)
      release(server)
    }

    const start = async (args: { op: McpSpawnOp; key: string }) => {
      const { op, key } = args
      const meta: McpMeta = {
        kind: EProcessKind.Mcp,
        key,
        serverId: op.serverId,
        ...(op.specHash === undefined ? {} : { specHash: op.specHash }),
      }
      const child = await keeper.spawn({
        id: mcpProcessId(op.serverId),
        cmd: [op.command, ...(op.args ?? [])],
        cwd: op.cwd,
        env: scrubEnv({ base: deps.env, extra: op.env }),
        input: true,
        capture: { kind: ECaptureKind.Stream, windowBytes: WINDOW_BYTES, lossless: true },
        meta,
      })
      servers.set(op.serverId, followServer({ child, meta, publish }))
      return { serverId: op.serverId, pid: child.pid, attached: false, seq: 0 }
    }

    const spawn = async (args: { op: McpSpawnOp; key: string }) => {
      const { serverId, specHash } = args.op
      for (let busy = spawning.get(serverId); busy; busy = spawning.get(serverId)) {
        await busy.catch(() => undefined)
      }
      const held = servers.get(serverId)
      if (held !== undefined && isAttachable({ held, specHash })) return attachedTo(held)
      const started = (async () => {
        if (held !== undefined) await drop(held)
        return await start(args)
      })()
      spawning.set(serverId, started)
      try {
        return await started
      } finally {
        spawning.delete(serverId)
      }
    }

    const write = (args: { server: McpServer; line: string }): boolean =>
      args.server.child.writeInput(new TextEncoder().encode(`${args.line}\n`))

    const writeLine = (args: { server: McpServer; line: string }): void => {
      if (write(args)) return
      throw new CallFailureError({
        code: ECallFailure.Internal,
        message: `could not write to the mcp server '${args.server.serverId}'`,
      })
    }

    const settlementOf = async (args: {
      server: McpServer
      timeoutMs: number
      call: CallContext
      ask: () => void
    }) => {
      const { server, call } = args
      const hold = server.waiters.hold(call.key)
      const cancel = (reason: string): void => {
        if (server.ended !== null) return
        write({ server, line: cancelLineOf({ key: call.key, reason }) })
      }
      try {
        args.ask()
        return await requestSettlement({
          hold,
          timeoutMs: args.timeoutMs,
          signal: call.signal,
          onTimeout: () => cancel('timed out'),
          onCancel: () => cancel('cancelled'),
        })
      } finally {
        server.waiters.drop(call.key)
      }
    }

    return {
      name: 'mcp',
      ops: [
        defineOp({
          op: 'mcp.spawn',
          run: ({ op, ctx: call }) => spawn({ op, key: call.key }),
          resume: async ({ op, ctx: call }) => {
            const held = servers.get(op.serverId)
            if (held === undefined) return null
            if (held.key === call.key) {
              return { serverId: op.serverId, pid: held.child.pid, attached: false, seq: 0 }
            }
            return isAttachable({ held, specHash: op.specHash }) ? attachedTo(held) : null
          },
        }),
        defineOp({
          op: 'mcp.send',
          run: async ({ op }) => {
            if (op.line.includes('\n')) {
              throw new CallFailureError({
                code: ECallFailure.InvalidInput,
                message: 'an mcp.send line cannot contain a newline',
              })
            }
            const server = serverOf(servers, op.serverId)
            if (server.ended !== null) throw notRunning(op.serverId)
            writeLine({ server, line: op.line })
            return null
          },
        }),
        defineOp({
          op: 'mcp.request',
          run: async ({ op, ctx: call }) => {
            const server = serverOf(servers, op.serverId)
            if (server.ended !== null) throw notRunning(op.serverId)
            const line = requestLineOf({ key: call.key, method: op.method, params: op.params })
            return await settlementOf({
              server,
              timeoutMs: op.timeoutMs,
              call,
              ask: () => writeLine({ server, line }),
            })
          },
          resume: async ({ op, ctx: call }) => {
            const server = servers.get(op.serverId)
            if (server === undefined) return null
            return await settlementOf({
              server,
              timeoutMs: op.timeoutMs,
              call,
              ask: () => {
                for (const { line } of server.lines) server.waiters.settleLine({ line })
                const { ended, stderr } = server
                if (ended !== null) server.waiters.end({ exit: ended, stderr: [...stderr] })
              },
            })
          },
        }),
        defineOp({
          op: 'mcp.read',
          run: async ({ op }) => {
            const server = serverOf(servers, op.serverId)
            return {
              lines: server.lines.filter((entry) => entry.seq > op.afterSeq),
              stderr: server.stderr,
              ended: server.ended,
            }
          },
        }),
        defineOp({
          op: 'mcp.close',
          run: async ({ op }) => {
            const server = serverOf(servers, op.serverId)
            servers.delete(op.serverId)
            server.child.closeInput()
            const exit = await server.closed
            release(server)
            return exit
          },
        }),
        defineOp({
          op: 'mcp.list',
          run: async () =>
            [...servers.values()].map((server) => ({
              serverId: server.serverId,
              pid: server.child.pid,
              running: server.ended === null,
            })),
        }),
      ],
      onConnect: announceEnded,
      detach: async () => undefined,
      stop: async () => {
        await Promise.allSettled([...servers.values()].map(drop))
      },
    }
  }
