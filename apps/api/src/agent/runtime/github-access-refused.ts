export class GithubAccessRefusedError extends Error {
  constructor(reason: string) {
    super(reason)
    this.name = 'GithubAccessRefusedError'
  }
}
