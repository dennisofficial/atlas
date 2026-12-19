import type { SendInput } from './types'

export enum EAdmission {
  Joined = 'joined',
  Deferred = 'deferred',
  Dropped = 'dropped',
}

export type AdmissionOptions = { joinable?: boolean; droppable?: boolean }

export class TurnGate {
  private open = true
  revision = 0
  private readonly deferredInputs: SendInput[] = []

  constructor(private readonly enqueue: (input: SendInput) => void) {}

  admit(input: SendInput, options: AdmissionOptions = {}): EAdmission {
    if (this.open && options.joinable !== false) {
      this.revision += 1
      this.enqueue(input)
      return EAdmission.Joined
    }
    if (options.droppable === true) return EAdmission.Dropped
    this.deferredInputs.push(input)
    return EAdmission.Deferred
  }

  close(): void {
    this.open = false
  }

  get accepting(): boolean {
    return this.open
  }

  get deferred(): readonly SendInput[] {
    return this.deferredInputs
  }

  takeDeferred(): readonly SendInput[] {
    const taken = [...this.deferredInputs]
    this.deferredInputs.length = 0
    return taken
  }
}
