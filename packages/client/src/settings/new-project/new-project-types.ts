import type { SecretPair } from '../access/secrets'

export enum ENewProjectStep {
  Source = 'Source',
  Repository = 'Repository',
  Details = 'Details',
}

export enum EProjectSource {
  Existing = 'Existing',
  NoRepo = 'NoRepo',
}

export interface ProjectDraft {
  source: EProjectSource
  repo: string | null
  repoQuery: string
  branch: string | null
  name: string
  nameTouched: boolean
  description: string
  additionalRepos: readonly string[]
  secrets: readonly SecretPair[]
}

export type ProjectDraftPatch = (patch: Partial<ProjectDraft>) => void
