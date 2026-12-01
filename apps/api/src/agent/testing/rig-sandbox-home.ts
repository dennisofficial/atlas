import { join } from 'node:path'

export const rigSandboxHomeOf = (args: { parent: string; sessionId: string }): string =>
  join(args.parent, args.sessionId)
