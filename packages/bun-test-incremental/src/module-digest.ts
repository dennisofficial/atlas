import { sha256 } from './digest'
import { isScript, loaderFor } from './module-shape'

type Loader = ReturnType<typeof loaderFor>

// Nest reads constructor parameter types at runtime through emitDecoratorMetadata.
const RUNTIME_TYPES_TSCONFIG = JSON.stringify({
  compilerOptions: { experimentalDecorators: true, emitDecoratorMetadata: true },
})

const transpilers = new Map<Loader, Bun.Transpiler>()
const digestsBySource = new Map<string, string>()

function transpilerFor(loader: Loader) {
  let transpiler = transpilers.get(loader)
  if (!transpiler) {
    transpiler = new Bun.Transpiler({ loader, tsconfig: RUNTIME_TYPES_TSCONFIG })
    transpilers.set(loader, transpiler)
  }
  return transpiler
}

function runtimeDigest(params: { loader: Loader; content: Buffer; sourceDigest: string }) {
  const { loader, content, sourceDigest } = params
  try {
    return `js:${sha256(transpilerFor(loader).transformSync(content.toString('utf8')))}`
  } catch {
    return sourceDigest
  }
}

/** Digest of the code Bun runs for an imported module: type-only and comment-only edits keep it. */
export function moduleDigest(params: { path: string; content: Buffer }) {
  const { path, content } = params
  const sourceDigest = sha256(content)
  if (!isScript(path)) return sourceDigest
  const loader = loaderFor(path)
  const memoKey = `${loader}:${sourceDigest}`
  let digest = digestsBySource.get(memoKey)
  if (digest === undefined) {
    digest = runtimeDigest({ loader, content, sourceDigest })
    digestsBySource.set(memoKey, digest)
  }
  return digest
}
