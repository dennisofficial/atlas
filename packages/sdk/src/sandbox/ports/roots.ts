import type { FileSystemPort } from '@dltech/atlas-core'

export type ReadRootsPort = FileSystemPort & { readonly readRoots?: readonly string[] }

/** The extra roots a file system port lets the agent read, beside its writable root. */
export const readRootsOf = (files: FileSystemPort): readonly string[] =>
  (files as ReadRootsPort).readRoots ?? []
