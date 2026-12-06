import {
  ERepoTracking,
  GIT_BRANCH_PATTERN,
  GITHUB_REPO_PATTERN,
  gitBranchSchema,
  githubRepoSchema,
} from '@dltech/atlas-core'
import { z } from 'zod'

export { ERepoTracking, GIT_BRANCH_PATTERN, GITHUB_REPO_PATTERN, gitBranchSchema, githubRepoSchema }
export const MAX_ADDITIONAL_REPOS = 10
export const MAX_PROJECT_NAME_LENGTH = 100
export const MAX_PROJECT_DESCRIPTION_LENGTH = 500
export const MAX_PROJECT_PHOTO_UPLOAD_BYTES = 512 * 1024
const MAX_PROJECT_PHOTO_BASE64_LENGTH = Math.ceil(MAX_PROJECT_PHOTO_UPLOAD_BYTES / 3) * 4

const base64DecodedByteLengthOf = (encoded: string): number => {
  const padding = encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0
  return Math.floor((encoded.length * 3) / 4) - padding
}

export const projectRepoSchema = z.object({
  repo: githubRepoSchema,
  branch: gitBranchSchema.optional(),
})
export type ProjectRepo = z.infer<typeof projectRepoSchema>

export const projectRepoTrackingSchema = projectRepoSchema.extend({
  tracking: z.enum(ERepoTracking),
})
export type ProjectRepoTracking = z.infer<typeof projectRepoTrackingSchema>

export const projectSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  repo: githubRepoSchema.nullable(),
  baseBranch: gitBranchSchema.nullable(),
  additionalRepos: z.array(projectRepoSchema),
  groupId: z.string().nullable(),
  repos: z.array(projectRepoTrackingSchema).optional(),
  description: z.string().default(''),
  photoUrl: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type Project = z.infer<typeof projectSchema>

export const projectWorkspaceSchema = z.object({
  projectId: z.string().min(1),
  repo: githubRepoSchema.nullable(),
  baseBranch: gitBranchSchema.nullable(),
  additionalRepos: z.array(projectRepoSchema),
  githubToken: z.string().nullable(),
  setupScript: z.string().nullish(),
})
export type ProjectWorkspace = z.infer<typeof projectWorkspaceSchema>

export const githubCloneUrlOf = (repo: string): string => `https://github.com/${repo}.git`

export const projectRepoInputSchema = z.strictObject({
  repo: githubRepoSchema,
  branch: gitBranchSchema.optional(),
})

export const projectSaveSchema = z.strictObject({
  name: z.string().min(1).max(MAX_PROJECT_NAME_LENGTH),
  repo: githubRepoSchema.nullable(),
  baseBranch: gitBranchSchema.nullable(),
  additionalRepos: z.array(projectRepoInputSchema).max(MAX_ADDITIONAL_REPOS),
  description: z.string().max(MAX_PROJECT_DESCRIPTION_LENGTH).optional(),
})
export type ProjectSave = z.infer<typeof projectSaveSchema>

export const projectIdInputSchema = z.strictObject({ projectId: z.string().min(1) })
export type ProjectIdInput = z.infer<typeof projectIdInputSchema>

export const projectUpdateSchema = projectSaveSchema.extend(projectIdInputSchema.shape)
export type ProjectUpdate = z.infer<typeof projectUpdateSchema>

export const projectListSchema = z.array(projectSchema)

export const projectMoveSchema = z.strictObject({
  projectId: z.string().min(1),
  beforeProjectId: z.string().min(1).nullable(),
})
export type ProjectMove = z.infer<typeof projectMoveSchema>

export const projectPhotoSetSchema = z.strictObject({
  projectId: z.string().min(1),
  data: z
    .base64()
    .min(1)
    .max(MAX_PROJECT_PHOTO_BASE64_LENGTH)
    .refine((encoded) => base64DecodedByteLengthOf(encoded) <= MAX_PROJECT_PHOTO_UPLOAD_BYTES, {
      message: `photo must be at most ${MAX_PROJECT_PHOTO_UPLOAD_BYTES} bytes`,
    }),
})
export type ProjectPhotoSet = z.infer<typeof projectPhotoSetSchema>
