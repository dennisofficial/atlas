export type FleetEvent = {
  type: string
  seq: number
  agentId?: string | undefined
  at?: string | undefined
  held?: boolean | undefined
  group?: string | undefined
}

export type FleetRelease = { seq: number; at: string | undefined }

type Ending = { agentId: string; seq: number; at: string | undefined }

type HeldEndingEvent = FleetEvent & { type: 'agent-ended'; held: true; agentId: string }

const isHeldEnding = (event: FleetEvent): event is HeldEndingEvent =>
  event.type === 'agent-ended' && event.held === true && event.agentId !== undefined

const isEnding = (event: FleetEvent): boolean =>
  event.type === 'agent-ended' && event.agentId !== undefined

const endingOf = (event: FleetEvent): Ending | undefined => {
  if (!isEnding(event) || event.agentId === undefined) return undefined
  return { agentId: event.agentId, seq: event.seq, at: event.at }
}

export function fleetReleasesOf(events: readonly FleetEvent[]): Map<string, FleetRelease> {
  const groupOf = new Map<string, string | undefined>()
  const restartedAt = new Map<string, number>()
  const held: Ending[] = []
  const endings: Ending[] = []
  for (const event of events) {
    if (event.type === 'agent-spawned') {
      if (event.agentId !== undefined && !groupOf.has(event.agentId)) {
        groupOf.set(event.agentId, event.group)
      }
      continue
    }
    if (event.type === 'agent-restarted') {
      if (event.agentId !== undefined) restartedAt.set(event.agentId, event.seq)
      continue
    }
    const ending = endingOf(event)
    if (ending === undefined) continue
    if (isHeldEnding(event)) held.push(ending)
    else endings.push(ending)
  }

  const releases = new Map<string, FleetRelease>()
  for (const member of held) {
    if ((restartedAt.get(member.agentId) ?? -1) > member.seq) continue
    const group = groupOf.get(member.agentId)
    if (group === undefined) continue
    const release = endings.find(
      (ending) => ending.seq > member.seq && groupOf.get(ending.agentId) === group,
    )
    if (release === undefined) continue
    releases.set(member.agentId, { seq: release.seq, at: release.at })
  }
  return releases
}

export function withFleetReleases<TEvent extends FleetEvent>(events: readonly TEvent[]): TEvent[] {
  const releases = fleetReleasesOf(events)
  if (releases.size === 0) return [...events]
  const movedByRelease = new Map<number, TEvent[]>()
  for (const event of events) {
    const release = isHeldEnding(event) ? releases.get(event.agentId) : undefined
    if (release === undefined) continue
    movedByRelease.set(release.seq, [...(movedByRelease.get(release.seq) ?? []), event])
  }
  const ordered: TEvent[] = []
  for (const event of events) {
    const moved = movedByRelease.get(event.seq)
    if (moved !== undefined) ordered.push(...moved)
    if (isHeldEnding(event) && releases.has(event.agentId)) continue
    ordered.push(event)
  }
  return ordered
}
