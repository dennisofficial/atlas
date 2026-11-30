import type { ToolDefinition, ToolOutcome } from './tool'

export enum ECloudSetting {
  McpServers = 'mcp-servers',
  Skills = 'skills',
  PersonalInstructions = 'personal-instructions',
  Files = 'files',
  Signing = 'signing',
}

export type CloudBacked = { name: string; cloud?: readonly ECloudSetting[] | undefined }

export const cloudSettingsChangedOf = (args: {
  tool: Pick<ToolDefinition, 'cloudSettingsChangedBy'> | undefined
  input: unknown
  result: ToolOutcome
}): readonly ECloudSetting[] => {
  if (!args.result.ok) return []
  return args.tool?.cloudSettingsChangedBy?.(args.input) ?? []
}

export const resourcesChangedBy = <T extends CloudBacked>(args: {
  changed: readonly ECloudSetting[]
  resources: readonly T[]
}): readonly T[] =>
  args.resources.filter(
    (resource) => resource.cloud?.some((setting) => args.changed.includes(setting)) === true,
  )

export const cloudSyncNeededBy = (changed: readonly ECloudSetting[]): boolean =>
  changed.includes(ECloudSetting.Files) || changed.includes(ECloudSetting.Signing)
