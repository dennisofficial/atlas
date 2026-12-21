export const EVERY_NAME = Symbol('every export')

export type Request = ReadonlySet<string> | typeof EVERY_NAME

type Names = Set<string> | typeof EVERY_NAME

export function addNames(known: Request | undefined, added: Request): Request {
  if (known === undefined) return added
  if (known === EVERY_NAME || added === EVERY_NAME) return EVERY_NAME
  return new Set([...known, ...added])
}

export class Demand {
  private readonly requested = new Map<string, Names>()
  private readonly pending = new Map<string, Names>()

  add(params: { file: string; names: Request }): boolean {
    const { file, names } = params
    const known = this.requested.get(file)
    if (known === EVERY_NAME) return false
    const waiting = this.pending.get(file)
    if (names === EVERY_NAME) {
      this.requested.set(file, EVERY_NAME)
      this.pending.set(file, EVERY_NAME)
      return waiting === undefined
    }
    let fresh: string[] | undefined
    for (const name of names) {
      if (known?.has(name)) continue
      fresh ??= []
      fresh.push(name)
    }
    if (fresh === undefined) return false
    if (known === undefined) this.requested.set(file, new Set(fresh))
    else for (const name of fresh) known.add(name)
    if (waiting === EVERY_NAME) return false
    if (waiting === undefined) {
      this.pending.set(file, new Set(fresh))
      return true
    }
    for (const name of fresh) waiting.add(name)
    return false
  }

  take(file: string): Request | undefined {
    const waiting = this.pending.get(file)
    this.pending.delete(file)
    return waiting
  }

  files() {
    return [...this.requested.keys()]
  }

  namesOf(file: string): Request | undefined {
    return this.requested.get(file)
  }
}
