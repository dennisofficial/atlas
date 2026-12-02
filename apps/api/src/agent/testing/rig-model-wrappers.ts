import { writeFileSync } from 'node:fs'

import { ERunFailureKind, ModelPort, type ModelTraits } from '@dltech/atlas-core'
import { TurnFault } from '@dltech/atlas-agent'
import type { ScriptedModelStep } from '@dltech/atlas-agent/testing'

import { recordingModelOf } from './model-requests'

export class FirstChunkMarker extends ModelPort {
  private marked = false

  constructor(
    private readonly args: {
      inner: ModelPort
      path: string
    },
  ) {
    super()
  }

  get identity(): ModelPort['identity'] {
    return this.args.inner.identity
  }

  override traits(): ModelTraits {
    return this.args.inner.traits?.() ?? {}
  }

  step: ModelPort['step'] = (stepArgs) => {
    const onChunk = stepArgs.onChunk
    return this.args.inner.step({
      ...stepArgs,
      onChunk: (chunk) => {
        if (!this.marked && chunk.type === 'text-delta') {
          this.marked = true
          writeFileSync(this.args.path, '1')
        }
        return onChunk?.(chunk) ?? chunk
      },
    })
  }
}

export const withFirstChunkMarker = (model: ModelPort): ModelPort => {
  const path = process.env.FIRST_CHUNK_FILE
  if (path === undefined || path === '') return model
  return new FirstChunkMarker({ inner: model, path })
}

export const recordModelOf = (args: {
  model: ModelPort
  host: string
  sessionId: string
}): ModelPort => {
  const path = process.env.MODEL_REQUESTS_FILE
  if (path === undefined || path === '') return args.model
  return recordingModelOf({ inner: args.model, path, host: args.host, sessionId: args.sessionId })
}

export const authFaultOf = (thrown: unknown): TurnFault | undefined => {
  if (typeof thrown !== 'object' || thrown === null) return undefined
  const fault = (thrown as { fault?: unknown }).fault
  if (fault !== 'auth') return undefined
  const message = (thrown as { message?: unknown }).message
  return new TurnFault({
    kind: ERunFailureKind.Auth,
    message: typeof message === 'string' ? message : 'the provider refused the credential',
  })
}

export const scriptedStepsOf = (steps: readonly ScriptedModelStep[]): ScriptedModelStep[] =>
  steps.map((step) => {
    if (!('throws' in step)) return step
    const fault = authFaultOf(step.throws)
    return fault === undefined ? step : { throws: fault }
  })
