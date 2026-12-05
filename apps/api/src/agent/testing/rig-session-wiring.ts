import type { SessionRuntimeFactory } from '@dltech/atlas-host'

import { contextDirOf } from '../runtime/session-paths'
import {
  createSessionRuntimeFactory,
  type SessionRuntimeFactoryArgs,
} from '../runtime/session-runtime-factory'
import { DiskContextContentStore } from './disk-context-content-store'
import { rigSandboxHomeOf } from './rig-sandbox-home'

export const rigRuntimeFactoryOf = (args: {
  sandboxHomeParent: string
  runtimeArgs: Omit<SessionRuntimeFactoryArgs, 'sandboxHome'>
}): SessionRuntimeFactory => {
  return async (claim) =>
    createSessionRuntimeFactory({
      ...args.runtimeArgs,
      sandboxHome: rigSandboxHomeOf({
        parent: args.sandboxHomeParent,
        sessionId: claim.sessionId,
      }),
    })(claim)
}

export const rigOperatorOf = (sandboxHomeParent: string) => ({
  operator: {
    sessionDir: (sessionId: string) => rigSandboxHomeOf({ parent: sandboxHomeParent, sessionId }),
    openValue: (sealed: string) => sealed,
  },
})

export const rigContextMirrorOf = (sandboxHomeParent: string) => {
  const root = process.env.CONTEXT_MIRROR_DIR
  if (root === undefined || root === '') return {}
  return {
    contextMirror: {
      content: new DiskContextContentStore({ root }),
      contextDir: (sessionId: string) =>
        contextDirOf(rigSandboxHomeOf({ parent: sandboxHomeParent, sessionId })),
    },
  }
}
