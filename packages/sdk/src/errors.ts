export class SdkUnsupportedError extends Error {
  readonly member: string

  constructor(member: string) {
    super(`${member} is not available in the in-process SDK`)
    this.name = 'SdkUnsupportedError'
    this.member = member
  }
}

export class SdkInputError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SdkInputError'
  }
}

export class SdkEventNotDeclaredError extends Error {
  readonly type: string

  constructor(type: string) {
    super(`the event type "${type}" is not declared by any plugin`)
    this.name = 'SdkEventNotDeclaredError'
    this.type = type
  }
}
