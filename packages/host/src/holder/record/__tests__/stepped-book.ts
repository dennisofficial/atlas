import {
  initialHostState,
  stepHostState,
  type HostState,
  type RecordEvent,
} from '@dltech/atlas-core'

import { RecordBookkeeping } from '../record-bookkeeping'

export class SteppedBook extends RecordBookkeeping {
  private state: HostState = initialHostState

  constructor() {
    super(() => this.state.book)
  }

  step(event: RecordEvent): void {
    this.state = stepHostState(this.state, event)
  }
}
