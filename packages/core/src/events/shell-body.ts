import type { EServiceStatus } from '../services/status'
import type { EKilledBy, EShellEndCause, EShellStatus } from '../shells/status'
import type { OomMemory } from '../pod/pod-oom'
import type { NoticeStamp } from './notice-stage'

export type BackgroundShellEventBody =
  | {
      type: 'background-shell-started'
      shellId: string
      command: string
      description?: string | undefined
      cwd?: string | undefined
      bootId?: string | undefined
      outputPath?: string | undefined
      execKey?: string | undefined
    }
  | {
      type: 'background-shell-ended'
      shellId: string
      command: string
      description?: string | undefined
      bootId?: string | undefined
      status: EShellStatus
      killedBy?: EKilledBy | undefined
      exitCode?: number | undefined
      cause?: EShellEndCause | undefined
      memory?: OomMemory | undefined
      output: string
      droppedCharacters: number
      remainingCharacters: number
      outputPath?: string | undefined
      outputStart?: number | undefined
      outputEnd?: number | undefined
      notice?: NoticeStamp | undefined
    }
  | {
      type: 'background-shell-awaiting-input'
      shellId: string
      command: string
      description?: string | undefined
      bootId?: string | undefined
      output: string
      droppedCharacters: number
      remainingCharacters: number
      inputSupported?: boolean | undefined
      outputPath?: string | undefined
      outputStart?: number | undefined
      outputEnd?: number | undefined
      notice?: NoticeStamp | undefined
    }
  | {
      type: 'background-shell-matched'
      shellId: string
      command: string
      description?: string | undefined
      bootId?: string | undefined
      pattern: string
      lines: string
      matchCount: number
      watchDisarmed?: boolean | undefined
      outputPath?: string | undefined
      outputStart?: number | undefined
      outputEnd?: number | undefined
      notice?: NoticeStamp | undefined
    }
  | {
      type: 'background-shell-still-running'
      shellId: string
      command: string
      description?: string | undefined
      runningForMs: number
      silentForMs: number
      checkInMs: number
      tail: string
    }

export type ServiceEventBody =
  | {
      type: 'service-started'
      serviceId: string
      agentId?: string | undefined
      name?: string | undefined
      pid?: number | undefined
      port?: number | undefined
      url?: string | undefined
      declarationHash?: string | undefined
      cwd?: string | undefined
      root?: string | undefined
      branch?: string | undefined
      command: string
      description?: string | undefined
      replaces?: string | undefined
      bootId?: string | undefined
    }
  | {
      type: 'service-ended'
      serviceId: string
      agentId?: string | undefined
      command: string
      description?: string | undefined
      bootId?: string | undefined
      status: EServiceStatus
      killedBy?: EKilledBy | undefined
      exitCode?: number | undefined
      cause?: EShellEndCause | undefined
      logPath?: string | undefined
      memory?: OomMemory | undefined
      tail: string
      restarting?: true | undefined
      notice?: NoticeStamp | undefined
    }
