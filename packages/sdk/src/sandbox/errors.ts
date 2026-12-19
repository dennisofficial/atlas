/** A provider's `resume` throws this when the sandbox it names no longer exists. */
export class SandboxSessionGoneError extends Error {
  constructor(message = 'The sandbox session no longer exists') {
    super(message)
    this.name = 'SandboxSessionGoneError'
  }
}
