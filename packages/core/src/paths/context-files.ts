export const SPAWN_FILES_MAX_COUNT = 32
export const SPAWN_FILES_MAX_BYTES = 4_000_000
export const SPAWN_FILE_MAX_BYTES = 2_000_000

export const ATLAS_CONTEXT_DIR_ENV = 'ATLAS_CONTEXT_DIR'

export type SpawnFile = { path: string; base64: string }

export type ContextFilePath = { ok: true; path: string } | { ok: false; reason: string }

const MAX_RELATIVE_PATH_LENGTH = 200

const BASE64_PATTERN = /^[A-Za-z0-9+/]*={0,2}$/

const isBase64 = (base64: string): boolean => base64.length % 4 === 0 && BASE64_PATTERN.test(base64)

export const spawnFileByteLengthOf = (file: SpawnFile): number => {
  const padding = file.base64.endsWith('==') ? 2 : file.base64.endsWith('=') ? 1 : 0
  return (file.base64.length / 4) * 3 - padding
}

export const spawnFileOfText = (args: { path: string; text: string }): SpawnFile => {
  let binary = ''
  for (const byte of new TextEncoder().encode(args.text)) binary += String.fromCharCode(byte)
  return { path: args.path, base64: btoa(binary) }
}

const CONTEXT_DIR_REFERENCES = [`$${ATLAS_CONTEXT_DIR_ENV}/`, `\${${ATLAS_CONTEXT_DIR_ENV}}/`]

export function contextRelativePathOf(args: { directory: string; path: string }): ContextFilePath {
  const directory = args.directory.replace(/\/+$/, '')
  for (const prefix of [`${directory}/`, ...CONTEXT_DIR_REFERENCES]) {
    if (args.path.startsWith(prefix)) return { ok: true, path: args.path.slice(prefix.length) }
  }
  if (args.path.startsWith('/')) {
    return {
      ok: false,
      reason: `${args.path} is outside $ATLAS_CONTEXT_DIR (${directory}); copy it there first`,
    }
  }
  return { ok: true, path: args.path }
}

export function contextFilePathOf(args: {
  directory: string
  relativePath: string
}): ContextFilePath {
  const relativePath = args.relativePath
  if (relativePath.length === 0) {
    return { ok: false, reason: 'name a file, not an empty path' }
  }
  if (relativePath.length > MAX_RELATIVE_PATH_LENGTH) {
    return {
      ok: false,
      reason: `${relativePath.slice(0, 40)}… is longer than ${MAX_RELATIVE_PATH_LENGTH} characters`,
    }
  }
  if (relativePath.startsWith('/')) {
    return {
      ok: false,
      reason: `${relativePath} is absolute; name it relative to $ATLAS_CONTEXT_DIR`,
    }
  }
  const segments = relativePath.split('/')
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    return {
      ok: false,
      reason: `${relativePath} has an empty, . or .. folder; name a file inside $ATLAS_CONTEXT_DIR`,
    }
  }
  return { ok: true, path: `${args.directory.replace(/\/+$/, '')}/${relativePath}` }
}

export function spawnFilesRefusalOf(files: readonly SpawnFile[] | undefined): string | null {
  if (files === undefined) return null
  if (files.length > SPAWN_FILES_MAX_COUNT) {
    return `attach at most ${SPAWN_FILES_MAX_COUNT} files, not ${files.length}`
  }
  let total = 0
  for (const file of files) {
    const resolved = contextFilePathOf({ directory: '', relativePath: file.path })
    if (!resolved.ok) return resolved.reason
    if (!isBase64(file.base64)) return `${file.path} is not carried as base64`
    const bytes = spawnFileByteLengthOf(file)
    if (bytes > SPAWN_FILE_MAX_BYTES) {
      return `${file.path} is ${bytes} bytes; attach files of at most ${SPAWN_FILE_MAX_BYTES} bytes each`
    }
    total += bytes
  }
  if (total > SPAWN_FILES_MAX_BYTES) {
    return `the attached files are ${total} bytes; attach at most ${SPAWN_FILES_MAX_BYTES} bytes in all`
  }
  return null
}

export const attachedFilesLineOf = (files: readonly SpawnFile[]): string =>
  `Attached to $ATLAS_CONTEXT_DIR: ${files.map((file) => file.path).join(', ')}`

export function spawnBriefOf(args: {
  brief: string | undefined
  files: readonly SpawnFile[]
}): string {
  const brief = args.brief?.trim() ?? ''
  if (args.files.length === 0) return brief
  const line = attachedFilesLineOf(args.files)
  return brief === '' ? line : `${brief}\n\n${line}`
}
