import { z } from 'zod'

export const ARTIFACT_STATUSES = ['building', 'ready', 'failed'] as const

export const artifactStatusSchema = z.enum(ARTIFACT_STATUSES)
export type ArtifactStatus = z.infer<typeof artifactStatusSchema>

const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/)

export const ARTIFACT_SUBDOMAIN_PATTERN = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/

export const artifactSubdomainSchema = z.string().regex(ARTIFACT_SUBDOMAIN_PATTERN)

export const artifactEntrySchema = z.strictObject({
  path: z.string().min(1).max(1024),
  tree: z.enum(['src', 'dist']),
  sha256: sha256Schema,
  size: z.number().int().nonnegative(),
  type: z.string().min(1),
})
export type ArtifactEntry = z.infer<typeof artifactEntrySchema>

export const artifactSpecInputSchema = z.record(z.string(), z.unknown())
export type ArtifactSpecInput = z.infer<typeof artifactSpecInputSchema>

export const artifactServeSchema = z.strictObject({
  spa: z.boolean(),
  notFound: z.string().min(1).optional(),
})
export type ArtifactServe = z.infer<typeof artifactServeSchema>

export const artifactRouteAiSchema = z.strictObject({
  env: z.array(z.string().min(1)).min(1),
})
export type ArtifactRouteAi = z.infer<typeof artifactRouteAiSchema>

export const artifactRouteSchema = z.strictObject({
  artifactId: z.string().min(1),
  subdomain: artifactSubdomainSchema,
  name: z.string().min(1),
  version: z.number().int().positive(),
  serve: artifactServeSchema,
  runtime: z.enum(['static', 'worker']).default('static'),
  worker: z.strictObject({ main: z.string().min(1) }).optional(),
  ai: artifactRouteAiSchema.optional(),
})
export type ArtifactRoute = z.infer<typeof artifactRouteSchema>

export const artifactBeginPublishInputSchema = z.strictObject({
  subdomain: artifactSubdomainSchema,
  entries: z.array(artifactEntrySchema).min(1).max(10_000),
})
export type ArtifactBeginPublishInput = z.infer<typeof artifactBeginPublishInputSchema>

export const artifactUploadSchema = z.strictObject({
  path: z.string().min(1),
  tree: z.enum(['src', 'dist']),
  sha256: sha256Schema,
  url: z.url(),
})
export type ArtifactUpload = z.infer<typeof artifactUploadSchema>

export const artifactBeginPublishOutputSchema = z.strictObject({
  artifactId: z.string().min(1),
  token: z.string().min(1),
  subdomain: z.string().min(1),
  version: z.number().int().positive(),
  uploads: z.array(artifactUploadSchema),
})
export type ArtifactBeginPublishOutput = z.infer<typeof artifactBeginPublishOutputSchema>

export const ARTIFACT_LOG_MAX_CHARS = 64 * 1024

export const artifactCommitPublishInputSchema = z.strictObject({
  artifactId: z.string().min(1),
  version: z.number().int().positive(),
  spec: artifactSpecInputSchema.optional(),
  log: z.string().max(ARTIFACT_LOG_MAX_CHARS).optional(),
  durationMs: z.number().int().nonnegative().optional(),
})
export type ArtifactCommitPublishInput = z.infer<typeof artifactCommitPublishInputSchema>

export const artifactCommitPublishOutputSchema = z.strictObject({
  subdomain: z.string().min(1),
  version: z.number().int().positive(),
  url: z.url(),
  status: artifactStatusSchema,
})
export type ArtifactCommitPublishOutput = z.infer<typeof artifactCommitPublishOutputSchema>

export const artifactSummarySchema = z.strictObject({
  subdomain: artifactSubdomainSchema,
  name: z.string().min(1),
  url: z.url(),
  status: artifactStatusSchema,
  updatedAt: z.string(),
})
export type ArtifactSummary = z.infer<typeof artifactSummarySchema>

export const artifactListOutputSchema = z.strictObject({
  artifacts: z.array(artifactSummarySchema),
})
export type ArtifactListOutput = z.infer<typeof artifactListOutputSchema>

export const artifactSubdomainInputSchema = z.strictObject({
  subdomain: z.string().min(1).max(120),
})
export type ArtifactSubdomainInput = z.infer<typeof artifactSubdomainInputSchema>

export const artifactBuildSchema = z.strictObject({
  status: artifactStatusSchema,
  log: z.string().nullable(),
  failure: z.string().nullable(),
  durationMs: z.number().int().nonnegative().nullable(),
  updatedAt: z.string(),
})
export type ArtifactBuild = z.infer<typeof artifactBuildSchema>

export const artifactGetOutputSchema = z.strictObject({
  artifact: artifactSummarySchema,
  build: artifactBuildSchema,
})
export type ArtifactGetOutput = z.infer<typeof artifactGetOutputSchema>

export const artifactSourceExportOutputSchema = z.strictObject({
  entries: z.array(z.strictObject({ path: z.string().min(1), url: z.url() })),
})
export type ArtifactSourceExportOutput = z.infer<typeof artifactSourceExportOutputSchema>

export const artifactUnpublishOutputSchema = z.strictObject({ ok: z.literal(true) })
export type ArtifactUnpublishOutput = z.infer<typeof artifactUnpublishOutputSchema>

export const ARTIFACT_NAME_PATTERN = /^[a-z0-9]([a-z0-9-]{0,46}[a-z0-9])?$/

export const artifactNameSchema = z.string().regex(ARTIFACT_NAME_PATTERN)

export const artifactCreateInputSchema = z.strictObject({ name: artifactNameSchema })
export type ArtifactCreateInput = z.infer<typeof artifactCreateInputSchema>

export const artifactCreateOutputSchema = z.strictObject({ artifact: artifactSummarySchema })
export type ArtifactCreateOutput = z.infer<typeof artifactCreateOutputSchema>

export const ARTIFACT_DATA_KEY_MAX_CHARS = 200
export const ARTIFACT_DATA_VALUE_MAX_BYTES = 1024 * 1024

export const artifactDataKeySchema = z.string().min(1).max(ARTIFACT_DATA_KEY_MAX_CHARS)

export const artifactDataEntrySchema = z.strictObject({
  key: artifactDataKeySchema,
  size: z.number().int().nonnegative(),
  updatedAt: z.string(),
})
export type ArtifactDataEntry = z.infer<typeof artifactDataEntrySchema>

export const artifactDataListInputSchema = z.strictObject({
  subdomain: z.string().min(1).max(120),
  prefix: z.string().max(ARTIFACT_DATA_KEY_MAX_CHARS).optional(),
})
export type ArtifactDataListInput = z.infer<typeof artifactDataListInputSchema>

export const artifactDataListOutputSchema = z.strictObject({
  entries: z.array(artifactDataEntrySchema),
})
export type ArtifactDataListOutput = z.infer<typeof artifactDataListOutputSchema>

export const artifactDataKeyInputSchema = z.strictObject({
  subdomain: z.string().min(1).max(120),
  key: artifactDataKeySchema,
})
export type ArtifactDataKeyInput = z.infer<typeof artifactDataKeyInputSchema>

export const artifactDataGetOutputSchema = z.strictObject({
  entry: artifactDataEntrySchema.extend({ value: z.json() }).nullable(),
})
export type ArtifactDataGetOutput = z.infer<typeof artifactDataGetOutputSchema>

export const artifactDataSetInputSchema = z.strictObject({
  subdomain: z.string().min(1).max(120),
  key: artifactDataKeySchema,
  value: z.json(),
})
export type ArtifactDataSetInput = z.infer<typeof artifactDataSetInputSchema>

export const artifactDataSetOutputSchema = z.strictObject({ entry: artifactDataEntrySchema })
export type ArtifactDataSetOutput = z.infer<typeof artifactDataSetOutputSchema>

export const artifactDataDeleteOutputSchema = z.strictObject({ deleted: z.boolean() })
export type ArtifactDataDeleteOutput = z.infer<typeof artifactDataDeleteOutputSchema>
