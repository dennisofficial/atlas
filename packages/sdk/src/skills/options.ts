import { localFiles, type WorkspaceFiles } from '../workspace-files'
import { sandboxFiles } from '../sandbox/files-adapter'
import type { SandboxProvider, SandboxSession } from '../sandbox/types'

export type SkillsPluginOptions = {
  /** Skill directories, resolved against the agent cwd. An explicit list replaces the default. */
  directories?: readonly string[] | undefined
  /** The workspace the plugin reads. Defaults to the local filesystem. */
  files?: WorkspaceFiles | undefined
  /** Read skills through a sandbox instead of the host filesystem. */
  sandbox?: SandboxProvider | SandboxSession | undefined
}

export const filesOf = (options: SkillsPluginOptions): WorkspaceFiles =>
  options.files ??
  (options.sandbox === undefined ? localFiles : sandboxFiles({ sandbox: options.sandbox }))
