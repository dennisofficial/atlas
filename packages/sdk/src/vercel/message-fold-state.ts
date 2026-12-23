import type {
  DynamicToolUIPart,
  ProviderMetadata,
  ReasoningUIPart,
  TextUIPart,
  UIMessageChunk,
} from 'ai'

export type ToolMetadata = NonNullable<
  Extract<UIMessageChunk, { type: 'tool-input-available' }>['toolMetadata']
>

export type Approval = {
  id: string
  approved?: boolean
  descriptor?: unknown
  requestReason?: string
  reason?: string
  isAutomatic?: boolean
  signature?: string
  inputSchemaInput?: unknown
}

export type ToolPart = {
  type: 'dynamic-tool'
  toolName: string
  toolCallId: string
  state: DynamicToolUIPart['state']
  input?: unknown
  output?: unknown
  errorText?: string
  rawInput?: string
  inputEncoding?: 'json' | 'text'
  preliminary?: boolean
  providerExecuted?: boolean
  title?: string
  toolMetadata?: ToolMetadata
  callProviderMetadata?: ProviderMetadata
  resultProviderMetadata?: ProviderMetadata
  approval?: Approval
}

export type DataPart = { type: `data-${string}`; id?: string; data: unknown }

export type FoldedPart = TextUIPart | ReasoningUIPart | ToolPart | DataPart

export type ActiveText = { part: TextUIPart; deltas: string[] }

export type ActiveReasoning = { part: ReasoningUIPart; deltas: string[] }

export type PartialCall = { text: string; toolName: string; inputEncoding?: 'json' | 'text' }

export type FoldState = {
  id: string
  metadata: unknown
  parts: FoldedPart[]
  written: boolean
  text: Map<string, ActiveText>
  reasoning: Map<string, ActiveReasoning>
  partial: Map<string, PartialCall>
}

export const blankState = (id: string): FoldState => ({
  id,
  metadata: undefined,
  parts: [],
  written: false,
  text: new Map(),
  reasoning: new Map(),
  partial: new Map(),
})
