export class SdkUnsupportedError extends Error {
  readonly member: string

  constructor(member: string) {
    super(`${member} is not available in the in-process SDK`)
    this.name = 'SdkUnsupportedError'
    this.member = member
  }
}
