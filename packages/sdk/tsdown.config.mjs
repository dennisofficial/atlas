import { readFileSync } from 'node:fs'

import { defineConfig } from 'tsdown'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
const version = process.env.SDK_VERSION ?? pkg.version

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    tools: 'src/prebuilt/index.ts',
    sandbox: 'src/sandbox/index.ts',
    'sandbox-vercel': 'src/sandbox/vercel/index.ts',
    'sandbox-eve': 'src/sandbox/eve/index.ts',
  },
  format: ['esm'],
  dts: false,
  clean: true,
  outExtensions: () => ({ js: '.js' }),
  define: { __SDK_VERSION__: JSON.stringify(version) },
  deps: { alwaysBundle: [/^@dltech\//], neverBundle: ['bun:sqlite', '@vercel/sandbox'] },
  outputOptions: { comments: false },
})
