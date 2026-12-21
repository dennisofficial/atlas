import { appendFileSync } from 'node:fs'
import { join } from 'node:path'

import type { ArtifactsPort } from '../control/artifacts-port'

export const ARTIFACT_CALLS_FILE = 'artifact-calls.jsonl'

type RigArtifact = { name: string; subdomain: string; url: string }

export const rigArtifactsPortOf = (args: { workspace: string | undefined }): ArtifactsPort => {
  const journal =
    args.workspace === undefined ? undefined : join(args.workspace, ARTIFACT_CALLS_FILE)
  const artifacts = new Map<string, RigArtifact>()
  const versions = new Map<string, number>()

  const record = (line: string): void => {
    if (journal === undefined) return
    appendFileSync(journal, `${line}\n`)
  }

  const artifactOf = (name: string): RigArtifact => ({
    name,
    subdomain: `sub-${name}`,
    url: `https://${name}.byatlas.site`,
  })

  return {
    list: async () => [...artifacts.values()],
    create: async ({ name }) => {
      record(`create:${name}`)
      const existing = artifacts.get(name)
      if (existing !== undefined) return existing
      const created = artifactOf(name)
      artifacts.set(name, created)
      return created
    },
    beginPublish: async ({ name }) => {
      const artifact = artifacts.get(name) ?? artifactOf(name)
      artifacts.set(name, artifact)
      const version = (versions.get(name) ?? 0) + 1
      versions.set(name, version)
      record(`begin:${name}:${version}`)
      return { artifactId: artifact.subdomain, version, uploads: [] }
    },
    commitPublish: async ({ commit }) => {
      record(`commit:${commit.artifactId}:${commit.version}`)
      for (const artifact of artifacts.values()) {
        if (artifact.subdomain === commit.artifactId) return artifact
      }
      throw new Error(`no artifact ${commit.artifactId}`)
    },
    source: async () => [],
    delete: async ({ name }) => {
      record(`delete:${name}`)
      const artifact = artifacts.get(name)
      if (artifact === undefined) throw new Error(`no artifact named ${name}`)
      artifacts.delete(name)
      return artifact
    },
    data: {
      list: async () => [],
      get: async () => null,
      set: async ({ key, value }) => ({
        key,
        size: Buffer.byteLength(JSON.stringify(value)),
        updatedAt: new Date().toISOString(),
      }),
      delete: async () => false,
    },
  }
}
