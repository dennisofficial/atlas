import { readFileSync } from 'node:fs'

import { defineConfig } from 'tsdown'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
const version = process.env.SDK_VERSION ?? pkg.version

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    tools: 'src/prebuilt/index.ts',
    workflow: 'src/workflow/index.ts',
    remote: 'src/remote/index.ts',
    'tool-parts': 'src/tool-parts/index.ts',
    'tool-view': 'src/tool-view/index.ts',
    'tool-view-react': 'src/tool-view/react/index.ts',
    'tool-view-react-native': 'src/tool-view/react-native/index.ts',
    folder: 'src/folder/index.ts',
    chat: 'src/chat/index.ts',
    sandbox: 'src/sandbox/index.ts',
    'sandbox-vercel': 'src/sandbox/vercel/index.ts',
    'sandbox-eve': 'src/sandbox/eve/index.ts',
    testing: 'src/testing/index.ts',
    store: 'src/streams/index.ts',
    'store-sqlite': 'src/streams/sqlite.ts',
    'store-postgres': 'src/streams/postgres.ts',
  },
  format: ['esm'],
  dts: false,
  clean: true,
  outExtensions: () => ({ js: '.js' }),
  define: { __SDK_VERSION__: JSON.stringify(version) },
  deps: { alwaysBundle: [/^@dltech\//], neverBundle: ['bun:sqlite', '@vercel/sandbox'] },
  outputOptions: { comments: false },
})
