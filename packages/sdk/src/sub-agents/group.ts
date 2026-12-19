export type SubAgentEnding = {
  agentId: string
  text: string
  clean: boolean
}

type Group = {
  key: string
  running: Set<string>
  held: SubAgentEnding[]
}

const groupOf = (args: { groups: Map<string, Group>; key: string }): Group => {
  const existing = args.groups.get(args.key)
  if (existing !== undefined) return existing
  const group: Group = { key: args.key, running: new Set(), held: [] }
  args.groups.set(args.key, group)
  return group
}

export class SpawnGroups {
  private readonly groups = new Map<string, Group>()
  private readonly byAgent = new Map<string, Group>()

  open(args: { key: string; agentId: string }): void {
    const group = groupOf({ groups: this.groups, key: args.key })
    group.running.add(args.agentId)
    this.byAgent.set(args.agentId, group)
  }

  async settle(args: {
    ending: SubAgentEnding
    join: (endings: readonly SubAgentEnding[]) => Promise<boolean>
  }): Promise<readonly SubAgentEnding[] | undefined> {
    const { ending } = args
    const group = this.byAgent.get(ending.agentId)
    if (group === undefined) return [ending]
    this.byAgent.delete(ending.agentId)
    group.running.delete(ending.agentId)
    if (ending.clean && group.running.size > 0) {
      if (await args.join([ending])) return undefined
      group.held.push(ending)
      return undefined
    }
    const endings = [...group.held, ending]
    group.held = []
    this.forgetIfDone(group)
    return endings
  }

  takeHeld(): readonly SubAgentEnding[] {
    const held = [...this.groups.values()].flatMap((group) => group.held)
    if (held.length === 0) return []
    for (const group of this.groups.values()) {
      group.held = []
      this.forgetIfDone(group)
    }
    return held
  }

  runningAgentIds(): readonly string[] {
    return [...this.byAgent.keys()]
  }

  clear(): void {
    this.groups.clear()
    this.byAgent.clear()
  }

  private forgetIfDone(group: Group): void {
    if (group.running.size > 0 || group.held.length > 0) return
    this.groups.delete(group.key)
  }
}
