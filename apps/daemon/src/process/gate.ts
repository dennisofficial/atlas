type Held = { promise: Promise<void>; release(): void }

const newHeld = (): Held => {
  let release: () => void = () => undefined
  const promise = new Promise<void>((resolve) => {
    release = resolve
  })
  return { promise, release }
}

export class Gate {
  private held: Held | null = null
  private removed = false

  shut(): void {
    if (!this.removed) this.held ??= newHeld()
  }

  lift(): void {
    this.held?.release()
    this.held = null
  }

  remove(): void {
    this.removed = true
    this.lift()
  }

  passage(): Promise<void> | undefined {
    return this.held?.promise
  }
}
