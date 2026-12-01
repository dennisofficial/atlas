import { EMcpTransportKind } from '@dltech/atlas-wire/web'

export { EMcpTransportKind }

export type McpTransportDraft = {
  kind: EMcpTransportKind
  command?: string | undefined
  args?: string[] | undefined
  env?: Record<string, string> | undefined
  url?: string | undefined
  headers?: Record<string, string> | undefined
}

export type McpSpecDraft = {
  transport?: McpTransportDraft | undefined
  disabled?: boolean | undefined
  proxy?: boolean | undefined
}

export type McpTransport =
  | {
      kind: EMcpTransportKind.Stdio
      command: string
      args?: string[]
      env?: Record<string, string>
    }
  | { kind: EMcpTransportKind.Http; url: string; headers?: Record<string, string> }

export interface McpSpec {
  name: string
  transport?: McpTransport
  disabled?: boolean
  proxy?: boolean
}

export interface McpServerIconDto {
  light?: string | undefined
  dark?: string | undefined
  lightEdge?: boolean | undefined
  darkEdge?: boolean | undefined
}

export interface McpServerDto extends McpSpec {
  updatedAt: string
  icon?: McpServerIconDto | undefined
}

export interface McpServerListDto {
  servers: McpServerDto[]
}
