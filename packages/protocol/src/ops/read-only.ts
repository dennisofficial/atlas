import type { OpName } from './index'

const READ_ONLY_OPS: ReadonlySet<string> = new Set<OpName>([
  'stat',
  'readLink',
  'readFile',
  'readBytes',
  'readLines',
  'readDirectory',
  'glob',
  'grep',
  'digestFile',
])

/** A read-only op changes nothing in the pod, so a lost call runs again instead of failing. */
export const isReadOnlyOp = (op: string): boolean => READ_ONLY_OPS.has(op)
