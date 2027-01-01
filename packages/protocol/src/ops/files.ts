import { EFileContent, EScan, EStop } from '@dltech/atlas-core'
import { z } from 'zod'

import { filesSearchOutputSchema } from '../files'
import { okResultSchema } from './result'

export const statOpSchema = z.object({ op: z.literal('stat'), path: z.string().min(1) }).strict()

export const readLinkOpSchema = z
  .object({ op: z.literal('readLink'), path: z.string().min(1) })
  .strict()

export const readFileOpSchema = z
  .object({ op: z.literal('readFile'), path: z.string().min(1) })
  .strict()

export const readBytesOpSchema = z
  .object({ op: z.literal('readBytes'), path: z.string().min(1) })
  .strict()

export const MAX_WHOLE_READ_BYTES = 32 * 1024 * 1024

export const readLinesOpSchema = z
  .object({
    op: z.literal('readLines'),
    path: z.string().min(1),
    firstLine: z.number().int().min(1),
    limit: z.number().int().min(1),
  })
  .strict()

export const writeFileOpSchema = z
  .object({
    op: z.literal('writeFile'),
    path: z.string().min(1),
    content: z.string(),
    encoding: z.enum(['utf8', 'base64']).optional(),
    mode: z.number().int().min(0).max(0o777).optional(),
    atomic: z.boolean().optional(),
  })
  .strict()

export const removeOpSchema = z
  .object({ op: z.literal('remove'), path: z.string().min(1) })
  .strict()

export const mkdirOpSchema = z.object({ op: z.literal('mkdir'), path: z.string().min(1) }).strict()

export const renameOpSchema = z
  .object({
    op: z.literal('rename'),
    from: z.string().min(1),
    to: z.string().min(1),
  })
  .strict()

export const fetchToFileOpSchema = z
  .object({
    op: z.literal('fetchToFile'),
    url: z.url(),
    path: z.string().min(1),
    size: z.number().int().min(0),
  })
  .strict()

export const digestFileOpSchema = z
  .object({ op: z.literal('digestFile'), path: z.string().min(1) })
  .strict()

export const putFileOpSchema = z
  .object({
    op: z.literal('putFile'),
    path: z.string().min(1),
    url: z.url(),
    size: z.number().int().min(0),
  })
  .strict()

export const readDirectoryOpSchema = z
  .object({ op: z.literal('readDirectory'), path: z.string().min(1) })
  .strict()

export const globOpSchema = z
  .object({
    op: z.literal('glob'),
    pattern: z.string().min(1),
    cwd: z.string().min(1),
    dot: z.boolean().optional(),
  })
  .strict()

export const searchFilesOpSchema = z
  .object({
    op: z.literal('searchFiles'),
    cwd: z.string().min(1),
    query: z.string().min(1),
    limit: z.number().int().min(1).max(200),
  })
  .strict()

export const grepOpSchema = z
  .object({
    op: z.literal('grep'),
    pattern: z.string().min(1),
    path: z.string().min(1),
    glob: z.string().min(1).optional(),
    caseInsensitive: z.boolean().optional(),
    maxResults: z.number().int().min(1).optional(),
  })
  .strict()

export const DIGEST_HEAD_BYTES = 8192

const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/)

export const digestFileResultSchema = z.object({
  sha256: sha256Schema,
  size: z.number().int().min(0),
  head: z.base64(),
})

export const putFileResultSchema = z.object({
  sha256: sha256Schema,
  size: z.number().int().min(0),
})

export const statResultSchema = z.object({
  size: z.number().int().min(0),
  mode: z.number().int().min(0),
  mtimeMs: z.number(),
  isFile: z.boolean(),
  isDirectory: z.boolean(),
})

const lineScanSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal(EScan.Selected),
    lines: z.array(z.string()),
    stop: z.enum(EStop),
    clipped: z.number().int().min(0),
    nextLine: z.number().int().min(1),
  }),
  z.object({ kind: z.literal(EScan.PastEnd), totalLines: z.number().int().min(0) }),
])

export const readLinesResultSchema = z.object({
  stat: statResultSchema,
  content: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal(EFileContent.Text), scan: lineScanSchema }),
    z.object({ kind: z.literal(EFileContent.NotText), head: z.base64() }),
    z.object({ kind: z.literal(EFileContent.NotAFile) }),
  ]),
})

export const directoryEntrySchema = z.object({
  name: z.string(),
  isFile: z.boolean(),
  isDirectory: z.boolean(),
})

export const grepMatchSchema = z.object({
  path: z.string(),
  line: z.number().int().min(1),
  column: z.number().int().min(1).optional(),
  text: z.string(),
})

export const filesOpSchemas = [
  statOpSchema,
  readLinkOpSchema,
  readFileOpSchema,
  readBytesOpSchema,
  readLinesOpSchema,
  writeFileOpSchema,
  removeOpSchema,
  mkdirOpSchema,
  renameOpSchema,
  fetchToFileOpSchema,
  digestFileOpSchema,
  putFileOpSchema,
  readDirectoryOpSchema,
  globOpSchema,
  searchFilesOpSchema,
  grepOpSchema,
] as const

export const filesResultSchemas = [
  okResultSchema({ op: 'stat', value: statResultSchema }),
  okResultSchema({ op: 'readLink', value: z.string().nullable() }),
  okResultSchema({ op: 'readFile', value: z.string() }),
  okResultSchema({ op: 'readBytes', value: z.base64() }),
  okResultSchema({ op: 'readLines', value: readLinesResultSchema }),
  okResultSchema({ op: 'writeFile', value: z.null() }),
  okResultSchema({ op: 'remove', value: z.null() }),
  okResultSchema({ op: 'mkdir', value: z.null() }),
  okResultSchema({ op: 'rename', value: z.null() }),
  okResultSchema({ op: 'fetchToFile', value: z.null() }),
  okResultSchema({ op: 'digestFile', value: digestFileResultSchema }),
  okResultSchema({ op: 'putFile', value: putFileResultSchema }),
  okResultSchema({ op: 'readDirectory', value: z.array(directoryEntrySchema) }),
  okResultSchema({ op: 'glob', value: z.array(z.string()) }),
  okResultSchema({ op: 'searchFiles', value: filesSearchOutputSchema }),
  okResultSchema({ op: 'grep', value: z.array(grepMatchSchema) }),
] as const

export const filesEventSchemas = [] as const

export type StatOp = z.infer<typeof statOpSchema>
export type ReadLinkOp = z.infer<typeof readLinkOpSchema>
export type ReadFileOp = z.infer<typeof readFileOpSchema>
export type ReadBytesOp = z.infer<typeof readBytesOpSchema>
export type ReadLinesOp = z.infer<typeof readLinesOpSchema>
export type ReadLinesResult = z.infer<typeof readLinesResultSchema>
export type WriteFileOp = z.infer<typeof writeFileOpSchema>
export type RemoveOp = z.infer<typeof removeOpSchema>
export type MkdirOp = z.infer<typeof mkdirOpSchema>
export type RenameOp = z.infer<typeof renameOpSchema>
export type FetchToFileOp = z.infer<typeof fetchToFileOpSchema>
export type DigestFileOp = z.infer<typeof digestFileOpSchema>
export type PutFileOp = z.infer<typeof putFileOpSchema>
export type DigestFileResult = z.infer<typeof digestFileResultSchema>
export type PutFileResult = z.infer<typeof putFileResultSchema>
export type ReadDirectoryOp = z.infer<typeof readDirectoryOpSchema>
export type GlobOp = z.infer<typeof globOpSchema>
export type SearchFilesOp = z.infer<typeof searchFilesOpSchema>
export type GrepOp = z.infer<typeof grepOpSchema>
export type StatResult = z.infer<typeof statResultSchema>
export type DirectoryEntry = z.infer<typeof directoryEntrySchema>
export type GrepMatch = z.infer<typeof grepMatchSchema>
