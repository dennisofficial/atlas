import { z } from 'zod'

import { okResultSchema } from './result'

const folderPathSchema = z.string().min(1)

export const folderAccessSchema = z
  .object({
    endpoint: z.string().min(1),
    region: z.string().min(1),
    bucket: z.string().min(1),
    prefix: z.string().regex(/^[^/].*\/$/),
    accessKeyId: z.string().min(1),
    secretAccessKey: z.string().min(1),
    sessionToken: z.string().min(1),
  })
  .strict()

export const folderSyncOpSchema = z
  .object({
    op: z.literal('folder.sync'),
    root: z.string().startsWith('/'),
    access: folderAccessSchema,
    snapshot: z.string().regex(/^[A-Za-z0-9_.:-]+$/),
    pull: z.boolean(),
    waitMs: z.number().int().min(0).max(60_000),
  })
  .strict()

export const folderProblemSchema = z
  .object({ path: folderPathSchema, reason: z.string().min(1) })
  .strict()

export const folderSyncResultSchema = z
  .object({
    pulled: z.boolean(),
    failure: z.string().min(1).nullable(),
    conflicts: z.array(z.object({ path: folderPathSchema, other: folderPathSchema }).strict()),
    unsaved: z.array(folderProblemSchema),
    notes: z.string().nullable(),
  })
  .strict()

export const FOLDER_NOTES_FILE = 'NOTES.md'
export const FOLDER_NOTES_MAX_BYTES = 32 * 1024

export const folderOpSchemas = [folderSyncOpSchema] as const

export const folderResultSchemas = [
  okResultSchema({ op: 'folder.sync', value: folderSyncResultSchema }),
] as const

export type FolderAccess = z.infer<typeof folderAccessSchema>
export type FolderSyncOp = z.infer<typeof folderSyncOpSchema>
export type FolderProblem = z.infer<typeof folderProblemSchema>
export type FolderSyncResult = z.infer<typeof folderSyncResultSchema>
