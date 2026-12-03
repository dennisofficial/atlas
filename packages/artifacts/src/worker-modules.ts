export type WorkerModuleType = 'js' | 'cjs' | 'json' | 'wasm' | 'text'

const MODULE_TYPES: Readonly<Record<string, WorkerModuleType>> = {
  js: 'js',
  mjs: 'js',
  cjs: 'cjs',
  json: 'json',
  wasm: 'wasm',
}

export function workerModuleTypeOf(path: string): WorkerModuleType {
  const name = path.slice(path.lastIndexOf('/') + 1)
  const dot = name.lastIndexOf('.')
  if (dot <= 0) return 'text'
  return MODULE_TYPES[name.slice(dot + 1).toLowerCase()] ?? 'text'
}
