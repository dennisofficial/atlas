import { localFiles, type WorkspaceFiles } from '../workspace-files'

export type SkillsPluginOptions = {
  /** Skill directories, resolved against the agent cwd. An explicit list replaces the default. */
  directories?: readonly string[] | undefined
  /** The workspace the plugin reads. Defaults to the local filesystem. */
  files?: WorkspaceFiles | undefined
}

export const filesOf = (options: SkillsPluginOptions): WorkspaceFiles => options.files ?? localFiles
