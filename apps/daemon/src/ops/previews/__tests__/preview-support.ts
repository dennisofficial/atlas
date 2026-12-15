import { existsSync, readFileSync } from 'node:fs'

import { CallFailureError, type CallOp, type PreviewTunnelStatus } from '@dltech/atlas-protocol'
import type { CallContext, DaemonGroup, RegisteredOp } from '@dltech/atlas-protocol/engine'

const PRELUDE = [
  '#!/bin/sh',
  'printf "%s\\n" "$$" >> "$START_PATH"',
  'printf "%s" "$TUNNEL_TOKEN" > "$TOKEN_PATH"',
  'printf "%s\\n" "$@" > "$ARGV_PATH"',
]

export const READY_SCRIPT = [
  ...PRELUDE,
  'printf "%s\\n" "INF Registered tunnel connection connIndex=0 event=0 protocol=quic"',
  'exec sleep 60',
].join('\n')

export const GROUP_SCRIPT = [
  ...PRELUDE,
  'sleep 300 &',
  'printf "%s\\n" "$!" >> "$START_PATH"',
  'printf "%s\\n" "INF Registered tunnel connection connIndex=0"',
  'exec sleep 60',
].join('\n')

export const CRASHING_SCRIPT = [
  '#!/bin/sh',
  'printf "%s\\n" "$(date +%s%N)" >> "$START_PATH"',
  'printf "%s\\n" "INF Registered tunnel connection connIndex=0"',
  'sleep 0.2',
  'exit 7',
].join('\n')

export const EXITING_SCRIPT = [
  '#!/bin/sh',
  'printf "%s\\n" "mise ERROR No version is set for shim: cloudflared" >&2',
  'exit 3',
].join('\n')

export const SILENT_SCRIPT = ['#!/bin/sh', 'echo $$ > "$PID_PATH"', 'exec sleep 60'].join('\n')

export const NOISY_SCRIPT = [
  '#!/bin/sh',
  'i=0',
  'while [ "$i" -lt 200 ]; do',
  '  printf "%s\\n" "noise noise noise noise noise noise" >&2',
  '  i=$((i + 1))',
  'done',
  'printf "%s\\n" "mise ERROR No version is set for shim: cloudflared" >&2',
  'exit 1',
].join('\n')

const CTX: CallContext = {
  key: 'k',
  signal: new AbortController().signal,
  output: () => undefined,
  publish: () => undefined,
}

const runOp = async (args: { group: DaemonGroup; op: CallOp }): Promise<unknown> => {
  const registered: RegisteredOp | undefined = args.group.ops.find((one) => one.op === args.op.op)
  if (registered === undefined) throw new Error(`no op ${args.op.op}`)
  return await registered.run({ op: args.op, ctx: CTX })
}

export const tunnelCalls = (args: { group: () => DaemonGroup }) => {
  const ensure = async (tunnelToken?: string): Promise<PreviewTunnelStatus> =>
    (await runOp({
      group: args.group(),
      op:
        tunnelToken === undefined
          ? { op: 'previews.ensure' }
          : { op: 'previews.ensure', tunnelToken },
    })) as PreviewTunnelStatus

  const status = async (): Promise<PreviewTunnelStatus> =>
    (await runOp({ group: args.group(), op: { op: 'previews.status' } })) as PreviewTunnelStatus

  const statusUntil = async (until: {
    state: PreviewTunnelStatus['state']
    ms: number
  }): Promise<PreviewTunnelStatus> => {
    for (let waited = 0; waited < until.ms; waited += 50) {
      const now = await status()
      if (now.state === until.state) return now
      await Bun.sleep(50)
    }
    throw new Error(`the tunnel never reached ${until.state}`)
  }

  return { ensure, status, statusUntil }
}

export const waitForFile = async (path: string): Promise<string> => {
  for (let turn = 0; turn < 100; turn += 1) {
    if (existsSync(path)) return readFileSync(path, 'utf8')
    await Bun.sleep(20)
  }
  throw new Error(`${path} was never written`)
}

export const linesUntil = async (args: {
  path: string
  count: number
  ms: number
}): Promise<number[]> => {
  let lines: number[] = []
  for (let waited = 0; waited < args.ms; waited += 50) {
    if (existsSync(args.path)) {
      lines = readFileSync(args.path, 'utf8')
        .split('\n')
        .filter((line) => line !== '')
        .map((line) => Number.parseInt(line, 10))
      if (lines.length >= args.count) return lines
    }
    await Bun.sleep(50)
  }
  return lines
}

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

export const diedWithin = async (args: { pid: number; ms: number }): Promise<boolean> => {
  for (let waited = 0; waited < args.ms; waited += 50) {
    if (!alive(args.pid)) return true
    await Bun.sleep(50)
  }
  return !alive(args.pid)
}

export const failureOf = async (work: Promise<unknown>): Promise<CallFailureError> => {
  const caught = await work.catch((error: unknown) => error)
  if (!(caught instanceof CallFailureError)) {
    throw new Error(`expected a CallFailureError, got ${String(caught)}`)
  }
  return caught
}
