import type { KeyEvent } from '@opentui/core'

import type { StreamSessionRow } from '@dltech/atlas-protocol'

import type { SessionClient } from './session-client'
import type { AgentModelTarget } from './use-agent-model'
import type { SettingDefinition, SettingValue, SettingsResolution } from '@dltech/atlas-core'

export type ChatSpeechSettings = {
  resolution: SettingsResolution
  write: (args: { definition: SettingDefinition; value: SettingValue }) => Promise<boolean>
}

export type ChatScreenHostProps = {
  client: SessionClient
  settings: ChatSpeechSettings
  sessionId: string
  title: string | null
  width: number
  height: number
  now: () => number
  cwd: string
  onBack: () => void
  onNew: () => void
  onModel: () => void
  onQuit: () => void
  onKeys: (handler: (key: KeyEvent) => boolean) => void
  choosingModel: boolean
  onViewedAgent: (target: AgentModelTarget | null) => void
  clientVersion: string
  teammates: readonly StreamSessionRow[]
  row: StreamSessionRow | undefined
  openUrl: (url: string) => void
  onOpenSession: (agentId: string) => void
  onSettings: () => void
  onAuth: () => void
}
