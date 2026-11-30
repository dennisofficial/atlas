export class LazyLoad {
  readonly done: Promise<void>
  private begin: () => void = () => undefined

  constructor(run: () => Promise<void>) {
    this.done = new Promise<void>((resolve, reject) => {
      let started = false
      this.begin = () => {
        if (started) return
        started = true
        run().then(resolve, reject)
      }
    })
    this.done.catch(() => undefined)
  }

  start(): Promise<void> {
    this.begin()
    return this.done
  }
}
