export class PathOutsideRootError extends Error {
  constructor(path: string, root: string) {
    super(`path "${path}" resolves outside the root "${root}"`)
    this.name = 'PathOutsideRootError'
  }
}
