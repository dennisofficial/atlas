import type { EOomScope, OomMemory } from '../pod/pod-oom'
import type { EPodResizeNotice } from '../pod/pod-resize-notice'
import type { ESetupPhase } from '../workspace/setup-notice'

export type PodEventBody =
  | {
      type: 'pod-resize-started'
      vcpus: number
      memoryGb: number
      diskGb?: number | undefined
      generation: number
    }
  | {
      type: 'pod-ran-out-of-memory'
      incidentId: string
      scope: EOomScope
      command?: string | undefined
      processes: number
      memory: OomMemory
    }
  | {
      type: 'pod-resized'
      vcpus: number
      memoryGb: number
      diskGb?: number | undefined
      generation: number
      outcome: EPodResizeNotice
      error?: string | undefined
    }
  | {
      type: 'sandbox-setup-reported'
      text: string
      failed: boolean
      phase?: ESetupPhase | undefined
    }
