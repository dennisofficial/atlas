import type { DaemonEvent } from '@dltech/atlas-protocol'

import type { KeptProcess } from '../../keeper/kept-process'
import { EOutputStream } from '../../keeper/protocol'
import type { McpMeta } from '../kept-meta'
import { McpWaiters } from './requests'

const BUFFER_LINES = 10_000
const EVENT_LINE_BYTES = 1024 * 1024
const STDERR_LINES = 40
const STDERR_BYTES = 8 * 1024

type Exit = { exitCode: number | null; signal: string | null }

export type McpServer = {
  serverId: string
  specHash: string | undefined
  key: string
  child: KeptProcess
  lines: { seq: number; line: string }[]
  stderr: string[]
  seq: number
  ended: Exit | null
  waiters: McpWaiters
  closed: Promise<Exit>
}

const lineSplitter = (onLine: (line: string) => void) => {
  let partial = ''
  const decoder = new TextDecoder()
  return {
    push: (bytes: Uint8Array): void => {
      const parts = (partial + decoder.decode(bytes, { stream: true })).split('\n')
      partial = parts.pop() ?? ''
      for (const part of parts) onLine(part)
    },
    flush: (): void => {
      if (partial !== '') onLine(partial)
      partial = ''
    },
  }
}

export const followServer = (args: {
  child: KeptProcess
  meta: McpMeta
  publish: (event: DaemonEvent) => void
}): McpServer => {
  const { child, meta, publish } = args
  const { serverId } = meta
  const window = child.windowOf(EOutputStream.Stdout)
  let truncatedHead = window.partialHead
  let stderrBytes = 0

  const server: McpServer = {
    serverId,
    specHash: meta.specHash,
    key: meta.key,
    child,
    lines: [],
    stderr: [],
    seq: window.droppedLines,
    ended: null,
    waiters: new McpWaiters(),
    closed: Promise.resolve({ exitCode: null, signal: null }),
  }

  const record = (line: string): void => {
    server.seq += 1
    if (truncatedHead) {
      truncatedHead = false
      return
    }
    server.lines.push({ seq: server.seq, line })
    if (server.lines.length > BUFFER_LINES) server.lines.shift()
    server.waiters.settleLine({ line })
    if (line.length > EVENT_LINE_BYTES) {
      publish({ type: 'mcp.dropped', serverId, seq: server.seq })
      return
    }
    publish({ type: 'mcp.message', serverId, seq: server.seq, line })
  }

  const recordStderr = (line: string): void => {
    if (server.stderr.length >= STDERR_LINES) return
    if (stderrBytes + line.length + 1 > STDERR_BYTES) return
    server.stderr.push(line)
    stderrBytes += line.length + 1
  }

  const stdout = lineSplitter(record)
  const stderr = lineSplitter(recordStderr)
  child.onData(({ stream, bytes }) => {
    if (stream === EOutputStream.Stdout) stdout.push(bytes)
    else stderr.push(bytes)
  })
  server.closed = child.exit().then((exit) => {
    stderr.flush()
    const ended = { exitCode: exit.exitCode, signal: exit.signal }
    server.ended = ended
    server.waiters.end({ exit: ended, stderr: [...server.stderr] })
    publish({ type: 'mcp.exited', serverId, ...ended })
    return ended
  })
  return server
}
