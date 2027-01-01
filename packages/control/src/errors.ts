export class UnknownThreadError extends Error {
  constructor(threadId: string) {
    super(`unknown thread ${threadId}`)
    this.name = 'UnknownThreadError'
  }
}

export class BacklogNotFoundError extends Error {
  constructor(projectId: string) {
    super(`unknown project ${projectId}`)
    this.name = 'BacklogNotFoundError'
  }
}

export class BacklogItemNotFoundError extends Error {
  constructor(number: number) {
    super(`this backlog has no item #${number}`)
    this.name = 'BacklogItemNotFoundError'
  }
}

export class BacklogInvalidError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BacklogInvalidError'
  }
}

export class BacklogAnswerOvertakenError extends Error {
  constructor(number: number) {
    super(`the question of #${number} changed while its session was being restored`)
    this.name = 'BacklogAnswerOvertakenError'
  }
}

export class RoutineKpiRefusedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RoutineKpiRefusedError'
  }
}

export class FactoryNotFoundError extends Error {
  constructor() {
    super('project not found')
    this.name = 'FactoryNotFoundError'
  }
}

export class FactoryRefusedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'FactoryRefusedError'
  }
}

export class LeaseConflictError extends Error {
  constructor(sessionId: string) {
    super(`lease for ${sessionId} changed concurrently`)
    this.name = 'LeaseConflictError'
  }
}

export class MainThreadOnlyKindError extends Error {
  constructor(kind: string) {
    super(`inbox kind "${kind}" can only be posted on the main thread`)
    this.name = 'MainThreadOnlyKindError'
  }
}
