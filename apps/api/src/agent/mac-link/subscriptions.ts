type Subscription = { ready: Promise<() => Promise<void>>; refs: number }

export class Subscriptions {
  private readonly held = new Map<string, Subscription>()

  async retain(key: string, subscribe: () => Promise<() => Promise<void>>): Promise<void> {
    let current = this.held.get(key)
    if (current === undefined) {
      current = { ready: subscribe(), refs: 0 }
      this.held.set(key, current)
    }
    current.refs += 1
    try {
      await current.ready
    } catch (error) {
      if (this.held.get(key) === current) this.held.delete(key)
      throw error
    }
  }

  async release(key: string): Promise<void> {
    const current = this.held.get(key)
    if (current === undefined) return
    current.refs -= 1
    if (current.refs > 0) return
    await this.drop(key, current)
  }

  async releaseAll(): Promise<void> {
    for (const [key, current] of [...this.held]) await this.drop(key, current)
  }

  private async drop(key: string, current: Subscription): Promise<void> {
    this.held.delete(key)
    const unsubscribe = await current.ready
    await unsubscribe()
  }
}
