export enum EContextThreadKind {
  TopLevel = 'top-level',
  Teammate = 'teammate',
  Spawned = 'spawned',
  Routine = 'routine',
  SubAgent = 'sub-agent',
}

export function sessionThreadKindOf(args: {
  spawnedBySessionId: string | null
  nested: boolean
  routineId: string | null
}): EContextThreadKind {
  if (args.routineId !== null) return EContextThreadKind.Routine
  if (args.spawnedBySessionId === null) return EContextThreadKind.TopLevel
  return args.nested ? EContextThreadKind.Teammate : EContextThreadKind.Spawned
}
