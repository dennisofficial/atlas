import { cpSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const SDK_PACKAGE_NAME = '@byatlas/agent-sdk'
export const COMP_AI_PACKAGE_NAME = '@trycompai/agent-sdk'

function filesUnder(root: string): readonly string[] {
  if (!statSync(root).isDirectory()) return [root]
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
}

function renameIn(args: { path: string; name: string }): void {
  const text = readFileSync(args.path, 'utf8')
  const renamed = text.replaceAll(SDK_PACKAGE_NAME, args.name)
  if (renamed !== text) writeFileSync(args.path, renamed)
}

export function writeMirror(args: { dist: string; out: string; name: string }): void {
  const manifest: { files: readonly string[] } = JSON.parse(
    readFileSync(join(args.dist, 'package.json'), 'utf8'),
  )
  rmSync(args.out, { recursive: true, force: true })
  const shipped = ['package.json', ...manifest.files]
  for (const entry of shipped) {
    cpSync(join(args.dist, entry), join(args.out, entry), { recursive: true })
  }
  for (const entry of shipped) {
    for (const path of filesUnder(join(args.out, entry))) renameIn({ path, name: args.name })
  }
}
