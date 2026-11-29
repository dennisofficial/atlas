import {
  mergeMcpSources,
  parseMcpRows,
  type McpCloudRow,
  type McpRejection,
  type MergedMcp,
} from '../core'

export type McpCloudRead = {
  rows: readonly McpCloudRow[]
  rejections: readonly McpRejection[]
}

export type McpConfigPort = {
  read(session: { sessionId: string }): Promise<McpCloudRead>
}

export const loadMcpConfig = (args: { cloud: McpCloudRead }): MergedMcp => {
  const cloud = parseMcpRows({ rows: args.cloud.rows, definedIn: 'the cloud' })
  return mergeMcpSources({
    sources: [{ ...cloud, rejections: [...args.cloud.rejections, ...cloud.rejections] }],
  })
}
