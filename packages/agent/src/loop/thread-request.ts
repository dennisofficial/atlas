import type { ThreadRequestPort, ToolDeclaration } from '@dltech/atlas-core'

import { assembleContext, type ContextAssemblyDeps } from './step-prepare'

const ADVISOR_STEP = 0

export const threadRequestOf = (args: {
  deps: ContextAssemblyDeps
  tools: () => readonly ToolDeclaration[]
}): ThreadRequestPort => {
  const port = async (request: Parameters<ThreadRequestPort>[0]) => {
    const { assembled } = await assembleContext(args.deps, {
      threadId: request.threadId,
      step: ADVISOR_STEP,
      provider: request.provider,
      imageCapabilities: request.imageCapabilities,
      beforeAnnotators: request.beforeAnnotators,
    })
    return { assembled, tools: args.tools() }
  }
  return port
}
