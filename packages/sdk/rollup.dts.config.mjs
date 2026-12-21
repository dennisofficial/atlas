import alias from '@rollup/plugin-alias'
import { defineConfig } from 'rollup'
import { dts } from 'rollup-plugin-dts'

const root = new URL('../../', import.meta.url).pathname
const types = (path) => `${root}packages/sdk/dist/types/${path}.d.ts`

const packages = {
  '@dltech/atlas-agent': types('packages/agent/src/index'),
  '@dltech/atlas-classifier': types('packages/classifier/src/index'),
  '@dltech/atlas-client/transcript': types('packages/client/src/transcript/index'),
  '@dltech/atlas-commands': types('packages/commands/src/index'),
  '@dltech/atlas-control': types('packages/control/src/index'),
  '@dltech/atlas-core': types('packages/core/src/index'),
  '@dltech/atlas-credentials': types('packages/credentials/src/index'),
  '@dltech/atlas-db': types('packages/db/src/index'),
  '@dltech/atlas-model-runtime': types('packages/model-runtime/src/index'),
  '@dltech/atlas-model-runtime/ai-sdk-model': types('packages/model-runtime/src/ai-sdk-model'),
  '@dltech/atlas-model-runtime/failure': types('packages/model-runtime/src/failure'),
  '@dltech/atlas-models': types('packages/models/src/index'),
  '@dltech/atlas-observability': types('packages/observability/src/index'),
  '@dltech/atlas-plugin-instructions/core': types('plugins/instructions/src/core/index'),
  '@dltech/atlas-plugin-mcp/pod': types('plugins/mcp/src/pod/index'),
  '@dltech/atlas-plugin-skills/core': types('plugins/skills/src/core/index'),
  '@dltech/atlas-plugin-sdk': types('packages/plugin-sdk/src/index'),
  '@dltech/atlas-plugin-web/core': types('plugins/web/src/core/index'),
  '@dltech/atlas-plugin-web/pod/schemas': types('plugins/web/src/pod/schemas'),
  '@dltech/atlas-plugin-web/pod': types('plugins/web/src/pod/index'),
  '@dltech/atlas-protocol': types('packages/protocol/src/index'),
  '@dltech/atlas-protocol/mac-link': types('packages/protocol/src/mac-link'),
  '@dltech/atlas-schedule': types('packages/schedule/src/index'),
  '@dltech/atlas-tools': types('packages/tools/src/index'),
  '@dltech/atlas-tool-view': types('packages/tool-view/src/index'),
  '@dltech/atlas-tool-view/react': types('packages/tool-view/src/react/index'),
  '@dltech/atlas-tool-view/react-native': types('packages/tool-view/src/react-native/index'),
  '@dltech/atlas-wire/web': types('packages/wire/src/web/index'),
}

const external = [
  /^ai$/,
  /^ai\//,
  /^@ai-sdk\//,
  /^chat$/,
  /^@vercel\/sandbox$/,
  /^zod$/,
  /^react$/,
  /^react\/.*/,
  /^react-dom$/,
  /^react-native$/,
  /^pg$/,
  /^@prisma\//,
  (id) => id.includes('prisma/schema/contract'),
]

const plugins = [
  alias({
    entries: [
      {
        find: /^@dltech\/atlas-tools$/,
        replacement: types('packages/tools/src/index'),
      },
      {
        find: /^@dltech\/atlas-tools\/(.+)$/,
        replacement: `${root}packages/sdk/dist/types/packages/tools/src/$1`,
      },
      {
        find: /^@dltech\/atlas-pods\/(.+)$/,
        replacement: `${root}packages/sdk/dist/types/packages/pods/src/$1`,
      },
      {
        find: /^\.\/prisma\/schema\/contract$/,
        replacement: `${root}packages/db/src/prisma/schema/contract.d.ts`,
      },
      ...Object.entries(packages)
        .sort(([a], [b]) => b.length - a.length)
        .map(([find, replacement]) => ({ find, replacement })),
    ],
  }),
  dts({ respectExternal: true }),
]

const bundle = (entry, file) => ({
  input: types(entry),
  external,
  plugins,
  output: { file: `${root}packages/sdk/dist/${file}`, format: 'es' },
})

export default defineConfig([
  bundle('packages/sdk/src/index', 'index.d.ts'),
  bundle('packages/sdk/src/prebuilt/index', 'tools.d.ts'),
  bundle('packages/sdk/src/workflow/index', 'workflow.d.ts'),
  bundle('packages/sdk/src/remote/index', 'remote.d.ts'),
  bundle('packages/sdk/src/tool-parts/index', 'tool-parts.d.ts'),
  bundle('packages/sdk/src/tool-view/index', 'tool-view.d.ts'),
  bundle('packages/sdk/src/tool-view/react/index', 'tool-view-react.d.ts'),
  bundle('packages/sdk/src/tool-view/react-native/index', 'tool-view-react-native.d.ts'),
  bundle('packages/sdk/src/folder/index', 'folder.d.ts'),
  bundle('packages/sdk/src/chat/index', 'chat.d.ts'),
  bundle('packages/sdk/src/sandbox/index', 'sandbox.d.ts'),
  bundle('packages/sdk/src/sandbox/vercel/index', 'sandbox-vercel.d.ts'),
  bundle('packages/sdk/src/sandbox/eve/index', 'sandbox-eve.d.ts'),
  bundle('packages/sdk/src/testing/index', 'testing.d.ts'),
  bundle('packages/sdk/src/streams/index', 'store.d.ts'),
  bundle('packages/sdk/src/streams/sqlite', 'store-sqlite.d.ts'),
  bundle('packages/sdk/src/streams/postgres', 'store-postgres.d.ts'),
])
