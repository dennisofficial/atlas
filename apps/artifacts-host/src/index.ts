import type { ArtifactHostEnv } from './env'
import { handleRequest } from './host'
import { roomLookupOf } from './realtime-http'

export { ArtifactAI, ArtifactAssets, ArtifactRealtime, ArtifactStorage } from './entrypoints'
export { ArtifactRoom } from './room'

export default {
  async fetch(request: Request, env: ArtifactHostEnv, ctx: ExecutionContext): Promise<Response> {
    const roomOf = roomLookupOf(env)
    return handleRequest({
      request,
      env,
      stubs: {
        storage: (args) => ctx.exports.ArtifactStorage({ props: args }),
        assets: (args) => ctx.exports.ArtifactAssets({ props: args }),
        realtime: (args) => ctx.exports.ArtifactRealtime({ props: args }),
        ai: (args) => ctx.exports.ArtifactAI({ props: args }),
        room: roomOf,
      },
    })
  },
}
