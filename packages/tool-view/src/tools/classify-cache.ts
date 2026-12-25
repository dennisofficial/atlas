import type { ToolCall } from '../tool-runs'
import type { Classification } from './kinds'

type Classify = (args: { call: ToolCall; cwd: string }) => Classification

type Cached = { deps: readonly unknown[]; value: Classification }

const classified = new WeakMap<object, Cached>()

const keyObjectOf = (call: ToolCall): object | null => {
  const output = call.output
  if (typeof output === 'object' && output !== null) return output
  const input = call.input
  if (typeof input === 'object' && input !== null) return input
  return null
}

const callDeps = (args: { call: ToolCall; cwd: string }): unknown[] => {
  const { call } = args
  return [
    call.callId,
    call.name,
    call.input,
    call.output,
    call.modelText,
    call.cwd,
    call.image,
    call.state,
    call.note,
    call.at,
    call.startedAt,
    call.waiting,
    call.settledAt,
    call.liveOutput,
    ...(call.attachments ?? []),
    args.cwd,
  ]
}

const sameDeps = (a: readonly unknown[], b: readonly unknown[]): boolean => {
  if (a.length !== b.length) return false
  for (let index = 0; index < a.length; index += 1) {
    if (!Object.is(a[index], b[index])) return false
  }
  return true
}

export function memoizedClassify(args: {
  call: ToolCall
  cwd: string
  compute: Classify
}): Classification {
  const key = keyObjectOf(args.call)
  if (key === null) return args.compute({ call: args.call, cwd: args.cwd })
  const deps = callDeps({ call: args.call, cwd: args.cwd })
  const held = classified.get(key)
  if (held !== undefined && sameDeps(held.deps, deps)) return held.value
  const value = args.compute({ call: args.call, cwd: args.cwd })
  classified.set(key, { deps, value })
  return value
}
