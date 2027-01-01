import { fakeBotGithub } from '@dltech/atlas-github/testing'

import type { SessionRuntimeFactoryArgs } from '../runtime/session-runtime-factory'

type RigGithub = Pick<SessionRuntimeFactoryArgs, 'github' | 'bot'>

export const rigGithubOf = (atlasBot: string | undefined): RigGithub => {
  if (atlasBot !== '1') return { github: { read: async () => null } }
  const fake = fakeBotGithub()
  return { github: { read: async () => fake.userToken }, bot: fake.bot }
}
