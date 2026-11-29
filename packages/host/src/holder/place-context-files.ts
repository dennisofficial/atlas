import { contextFilePathOf, type SpawnFile } from '@dltech/atlas-core'

export const CONTEXT_FILES_PLACED_MARKER = '.context-files-placed'

export type ContextFileWrites = {
  exists(args: { path: string }): Promise<boolean>
  mkdir(args: { path: string }): Promise<void>
  writeFile(args: { path: string; content: Uint8Array }): Promise<void>
}

export type ContextFilePlacement = { written: number; refused: readonly string[] }

const parentOf = (path: string): string => {
  const index = path.lastIndexOf('/')
  return index <= 0 ? '/' : path.slice(0, index)
}

const bytesOf = (file: SpawnFile): Uint8Array => new Uint8Array(Buffer.from(file.base64, 'base64'))

export const placeContextFiles = async (args: {
  files: readonly SpawnFile[]
  directory: string
  marker: string
  writes: ContextFileWrites
}): Promise<ContextFilePlacement> => {
  if (await args.writes.exists({ path: args.marker })) return { written: 0, refused: [] }
  const refused: string[] = []
  let written = 0
  for (const file of args.files) {
    const target = contextFilePathOf({ directory: args.directory, relativePath: file.path })
    if (!target.ok) {
      refused.push(target.reason)
      continue
    }
    await args.writes.mkdir({ path: parentOf(target.path) })
    await args.writes.writeFile({ path: target.path, content: bytesOf(file) })
    written += 1
  }
  if (refused.length > 0) return { written, refused }
  await args.writes.mkdir({ path: parentOf(args.marker) })
  await args.writes.writeFile({
    path: args.marker,
    content: new TextEncoder().encode(args.files.map((file) => file.path).join('\n')),
  })
  return { written, refused }
}

export type ContextFilePort = {
  stat(args: { path: string }): Promise<unknown>
  mkdir(args: { path: string }): Promise<unknown>
  writeFile(args: { path: string; content: Uint8Array }): Promise<unknown>
}

const isMissing = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT'

export const contextFilesPlacerOf =
  (args: { directory: string; marker: string; port: ContextFilePort }) =>
  async (placed: { files: readonly SpawnFile[] }): Promise<ContextFilePlacement> =>
    await placeContextFiles({
      files: placed.files,
      directory: args.directory,
      marker: args.marker,
      writes: {
        exists: async ({ path }) =>
          await args.port.stat({ path }).then(
            () => true,
            (error: unknown) => {
              if (isMissing(error)) return false
              throw error
            },
          ),
        mkdir: async ({ path }) => {
          await args.port.mkdir({ path })
        },
        writeFile: async ({ path, content }) => {
          await args.port.writeFile({ path, content })
        },
      },
    })
