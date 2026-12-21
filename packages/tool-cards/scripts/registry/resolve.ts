import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { owned, STOCK_COMPONENTS, uiRoot, type Owned } from './sources'

export type Resolution =
  | { kind: 'atlas'; path: string; owner: Owned }
  | { kind: 'stock'; name: string }
  | { kind: 'utils' }
  | { kind: 'sdk'; specifier: string }
  | { kind: 'highlighter'; specifier: string }
  | { kind: 'npm'; name: string }

const CANDIDATES = ['', '.tsx', '.ts', '/index.tsx', '/index.ts']

const withExtension = (base: string): string | undefined =>
  CANDIDATES.map((suffix) => `${base}${suffix}`).find((path) => existsSync(path))

const stockNameOf = (path: string): string | undefined => {
  const name = path.endsWith('.tsx') ? path.slice(0, -4) : path
  return (STOCK_COMPONENTS as readonly string[]).includes(name) ? name : undefined
}

const atlasOf = (path: string): Resolution => {
  const owner = owned.get(path)
  if (owner === undefined) throw new Error(`Atlas source is not owned by an item: ${path}`)
  return { kind: 'atlas', path, owner }
}

export function resolveSpecifier(args: { fromFile: string; specifier: string }): Resolution {
  const { fromFile, specifier } = args
  if (specifier.startsWith('.')) {
    const path = withExtension(join(dirname(fromFile), specifier))
    if (path === undefined) throw new Error(`Cannot resolve ${specifier} from ${fromFile}`)
    return atlasOf(path)
  }
  if (specifier.startsWith('#components/')) {
    const name = stockNameOf(specifier.slice('#components/'.length))
    if (name === undefined) throw new Error(`Unknown stock component: ${specifier}`)
    return { kind: 'stock', name }
  }
  if (specifier === '#lib/utils' || specifier === 'cn') return { kind: 'utils' }
  if (specifier === '#lib/highlighter') {
    return { kind: 'highlighter', specifier: '@/lib/highlighter' }
  }
  if (specifier === '#hooks/use-highlighted-code') {
    return { kind: 'highlighter', specifier: '@/hooks/use-highlighted-code' }
  }
  if (specifier.startsWith('#lib/') || specifier.startsWith('#hooks/')) {
    const path = withExtension(join(uiRoot, specifier.slice(1)))
    if (path === undefined) throw new Error(`Cannot resolve ${specifier} from ${fromFile}`)
    return atlasOf(path)
  }
  if (specifier.startsWith('@dltech/atlas-ui/components/')) {
    const name = stockNameOf(specifier.slice('@dltech/atlas-ui/components/'.length))
    if (name === undefined) throw new Error(`Unknown stock component: ${specifier}`)
    return { kind: 'stock', name }
  }
  if (specifier === '@dltech/atlas-ui/hooks/use-highlighted-code') {
    return { kind: 'highlighter', specifier: '@/hooks/use-highlighted-code' }
  }
  if (
    specifier.startsWith('@dltech/atlas-ui/ai/') ||
    specifier.startsWith('@dltech/atlas-ui/lib/') ||
    specifier.startsWith('@dltech/atlas-ui/hooks/')
  ) {
    const subpath = specifier.slice('@dltech/atlas-ui/'.length)
    const path = withExtension(join(uiRoot, subpath))
    if (path === undefined) throw new Error(`Cannot resolve ${specifier} from ${fromFile}`)
    return atlasOf(path)
  }
  if (specifier === '@dltech/atlas-tool-view/react') {
    return { kind: 'sdk', specifier: '@byatlas/agent-sdk/tool-view/react' }
  }
  if (specifier === '@dltech/atlas-tool-view') {
    return { kind: 'sdk', specifier: '@byatlas/agent-sdk/tool-view' }
  }
  if (specifier.startsWith('@dltech/')) {
    throw new Error(`Unknown Atlas package import: ${specifier}`)
  }
  return { kind: 'npm', name: packageNameOf(specifier) }
}

export function packageNameOf(specifier: string): string {
  const parts = specifier.split('/')
  return specifier.startsWith('@') ? `${parts[0]}/${parts[1]}` : (parts[0] ?? specifier)
}
