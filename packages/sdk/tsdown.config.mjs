import { readFileSync } from 'node:fs'

import { defineConfig } from 'tsdown'

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  dts: false,
  clean: true,
  outExtensions: () => ({ js: '.js' }),
  define: { __SDK_VERSION__: JSON.stringify(version) },
  deps: { alwaysBundle: [/^@dltech\//] },
})
