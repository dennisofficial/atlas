import type { ArtifactHostEnv } from './env'
import { handleRequest } from './host'

export { ArtifactAssets, ArtifactStorage } from './entrypoints'

export default {
  async fetch(request: Request, env: ArtifactHostEnv, ctx: ExecutionContext): Promise<Response> {
    return handleRequest({
      request,
      env,
      stubs: {
        storage: (args) => ctx.exports.ArtifactStorage({ props: args }),
        assets: (args) => ctx.exports.ArtifactAssets({ props: args }),
      },
    })
  },
}
