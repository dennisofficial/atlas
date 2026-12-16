import { existsSync, mkdirSync, realpathSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

const APP_ROOT = resolve(import.meta.dir, '..')

export function nodeHeadersDir(node: string) {
  return join(dirname(node), '..', 'include', 'node')
}

export function buildPaneInput({ platform = process.platform, root = APP_ROOT } = {}) {
  if (platform !== 'darwin') return
  const node = Bun.which('node')
  if (!node) throw new Error('Building the Mac browser requires Node and its N-API headers')
  const headers = nodeHeadersDir(realpathSync(node))
  if (!existsSync(join(headers, 'node_api.h'))) throw new Error(`No N-API headers at ${headers}`)
  mkdirSync(join(root, 'build'), { recursive: true })
  const result = Bun.spawnSync({
    cwd: root,
    cmd: [
      'xcrun',
      'clang',
      '-fobjc-arc',
      '-bundle',
      '-undefined',
      'dynamic_lookup',
      '-framework',
      'Cocoa',
      '-I',
      headers,
      '-o',
      'build/pane-input.node',
      'native/pane-input.m',
    ],
    stdio: ['ignore', 'inherit', 'inherit'],
  })
  if (result.exitCode !== 0) throw new Error(`clang exited ${result.exitCode} building pane-input`)
}

if (import.meta.main) buildPaneInput()
