import { EKilledBy, type Event } from '@dltech/atlas-core'

const shellKey = (args: { shellId: string; command: string }): string =>
  `${args.shellId}${args.command}`

/**
 * Teardown once re-recorded an ending for every shell a turn had already settled, appending a
 * second background-shell-ended behind the real one with killedBy session-end and empty output.
 * Those duplicates sit in old logs permanently, so a session-end ending that follows a clean
 * ending for the same shell and command is dropped — keyed on the command too, because a shell id
 * is reused across restarts and a fresh shell under it must still announce.
 *
 * The same teardown re-recorded shells the model had already killed through shell_kill, whose
 * ending was delivered as the tool result: the synthesized copy carries no output. An ending with
 * real output is always kept, because output means it was the telling rather than a dupe.
 */
export function droppedShellEndingIds(args: {
  events: readonly Event[]
  repeated: ReadonlySet<string>
}): ReadonlySet<string> {
  const settled = new Set<string>()
  const claimed = new Set<string>()
  const dropped = new Set<string>()

  for (const event of args.events) {
    if (event.type === 'tool-result' && event.name === 'shell_kill') {
      const output = event.output
      if (typeof output === 'object' && output !== null) {
        const record: { shellId?: unknown; command?: unknown } = output
        if (typeof record.shellId === 'string') {
          claimed.add(
            shellKey({
              shellId: record.shellId,
              command: typeof record.command === 'string' ? record.command : '',
            }),
          )
        }
      }
    }

    if (event.type !== 'background-shell-ended') continue

    if (args.repeated.has(event.id as string)) {
      dropped.add(event.id as string)
      continue
    }

    const key = shellKey(event)
    const redundant =
      event.killedBy === EKilledBy.SessionEnd
        ? settled.has(key)
        : event.killedBy === EKilledBy.Model && event.output === '' && claimed.has(key)
    if (redundant) {
      dropped.add(event.id as string)
      continue
    }

    if (event.killedBy !== EKilledBy.SessionEnd) settled.add(key)
  }

  return dropped
}
