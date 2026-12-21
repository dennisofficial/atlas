import { z } from 'zod'

export const ARTIFACT_NAME_PATTERN = /^[a-z0-9]([a-z0-9-]{0,46}[a-z0-9])?$/

export const ARTIFACT_DATA_KEY_MAX_CHARS = 200

export const artifactNameSchema = z
  .string()
  .regex(ARTIFACT_NAME_PATTERN, 'name a lowercase slug of 1 to 48 letters, digits or dashes')

export const createInputSchema = z.strictObject({ name: artifactNameSchema })

export const pushInputSchema = z.strictObject({ name: artifactNameSchema })

export const pullInputSchema = z.strictObject({ name: artifactNameSchema })

export const deleteInputSchema = z.strictObject({ name: artifactNameSchema })

export const listInputSchema = z.strictObject({})

export enum EArtifactDataAction {
  List = 'list',
  Get = 'get',
  Set = 'set',
  Delete = 'delete',
}

export const dataInputSchema = z.strictObject({
  name: artifactNameSchema,
  action: z.enum(EArtifactDataAction),
  key: z.string().min(1).max(ARTIFACT_DATA_KEY_MAX_CHARS).optional(),
  value: z.json().optional(),
  prefix: z.string().max(ARTIFACT_DATA_KEY_MAX_CHARS).optional(),
})

export const specObjectSchema = z.record(z.string(), z.unknown())

export type SpecDataInput = z.infer<typeof dataInputSchema>
