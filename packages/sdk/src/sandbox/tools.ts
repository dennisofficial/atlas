import type { ToolSet } from 'ai'

import { bashTool } from '../prebuilt/bash'
import { fileTools } from '../prebuilt/file-tools'
import { sessionOf } from './files-adapter'
import type { SandboxProvider, SandboxSession } from './types'

/** The prebuilt `bash`, `read`, `grep`, `glob`, `write` and `edit` tools, all through one sandbox. */
export const sandboxTools = (options: {
  readonly sandbox: SandboxProvider | SandboxSession
  readonly timeoutMs?: number | undefined
  readonly env?: Record<string, string | undefined> | undefined
}): ToolSet => {
  const sandbox = sessionOf(options.sandbox)
  return {
    ...fileTools({ sandbox }),
    ...bashTool({ sandbox, timeoutMs: options.timeoutMs, env: options.env }),
  }
}
