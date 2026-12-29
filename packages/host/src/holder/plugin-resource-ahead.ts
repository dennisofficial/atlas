export class AheadReloads {
  private readonly passedOver = new Map<string, boolean>()

  begin(resource: string): void {
    this.passedOver.set(resource, false)
  }

  passOver(resource: string): boolean {
    if (!this.passedOver.has(resource)) return false
    this.passedOver.set(resource, true)
    return true
  }

  end(resource: string): { passedOver: boolean } {
    const passedOver = this.passedOver.get(resource) === true
    this.passedOver.delete(resource)
    return { passedOver }
  }
}
