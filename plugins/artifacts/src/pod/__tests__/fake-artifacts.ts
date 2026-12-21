import type { JsonValue } from '@dltech/atlas-core'
import type {
  PodArtifact,
  PodArtifactCommit,
  PodArtifactDataEntry,
  PodArtifacts,
} from '@dltech/atlas-plugin-sdk'

export type FakeArtifacts = {
  port: PodArtifacts
  artifacts: Map<string, PodArtifact>
  uploads: Map<string, Uint8Array>
  commits: PodArtifactCommit[]
  calls: string[]
  store: Map<string, JsonValue>
}

const artifactOf = (name: string): PodArtifact => ({
  name,
  subdomain: `sub-${name}`,
  url: `https://${name}.byatlas.site`,
})

const entryOf = (args: { key: string; value: JsonValue }): PodArtifactDataEntry => ({
  key: args.key,
  size: Buffer.byteLength(JSON.stringify(args.value)),
  updatedAt: '2026-12-03T10:00:00.000Z',
})

export const fakeArtifacts = (
  args: {
    existing?: readonly string[]
    sources?: readonly { path: string; url: string }[]
    preview?: boolean | undefined
  } = {},
): FakeArtifacts => {
  const artifacts = new Map(args.existing?.map((name) => [name, artifactOf(name)]) ?? [])
  const uploads = new Map<string, Uint8Array>()
  const commits: PodArtifactCommit[] = []
  const calls: string[] = []
  const store = new Map<string, JsonValue>()
  const versions = new Map<string, number>()

  const bySubdomain = (subdomain: string): PodArtifact => {
    for (const artifact of artifacts.values()) {
      if (artifact.subdomain === subdomain) return artifact
    }
    throw new Error(`no artifact ${subdomain}`)
  }

  const port: PodArtifacts = {
    list: async () => {
      calls.push('list')
      return [...artifacts.values()]
    },
    create: async ({ name }) => {
      calls.push(`create:${name}`)
      const existing = artifacts.get(name)
      if (existing !== undefined) return existing
      const created = artifactOf(name)
      artifacts.set(name, created)
      return created
    },
    beginPublish: async ({ name, files }) => {
      calls.push(`begin:${name}`)
      const artifact = artifacts.get(name)
      if (artifact === undefined) throw new Error(`${name} is not one of your artifacts`)
      const version = (versions.get(artifact.subdomain) ?? 0) + 1
      versions.set(artifact.subdomain, version)
      const mirrored = files.some((file) => file.tree === 'dist')
        ? []
        : files.map((file) => ({ ...file, tree: 'dist' as const }))
      return {
        artifactId: artifact.subdomain,
        version,
        uploads: [...files, ...mirrored].map((file) => ({
          path: file.path,
          tree: file.tree,
          url: `https://upload.test/${artifact.subdomain}/${version}/${file.tree}/${file.path}`,
        })),
        ...(args.preview === true
          ? {
              previewUploadUrl: `https://upload.test/${artifact.subdomain}/${version}/preview.jpg`,
            }
          : {}),
      }
    },
    commitPublish: async (commit) => {
      calls.push(`commit:${commit.artifactId}`)
      commits.push(commit)
      return bySubdomain(commit.artifactId)
    },
    source: async () => args.sources ?? [],
    delete: async ({ name }) => {
      calls.push(`delete:${name}`)
      const artifact = artifacts.get(name)
      if (artifact === undefined) {
        throw new Error(`no artifact named ${name}; create it with artifact_create`)
      }
      artifacts.delete(name)
      return artifact
    },
    data: {
      list: async ({ prefix }) => {
        calls.push('data:list')
        return [...store.keys()]
          .filter((key) => prefix === undefined || key.startsWith(prefix))
          .map((key) => entryOf({ key, value: store.get(key) ?? null }))
      },
      get: async ({ key }) => {
        calls.push(`data:get:${key}`)
        const value = store.get(key)
        return value === undefined ? null : { ...entryOf({ key, value }), value }
      },
      set: async ({ key, value }) => {
        calls.push(`data:set:${key}`)
        store.set(key, value)
        return entryOf({ key, value })
      },
      delete: async ({ key }) => {
        calls.push(`data:delete:${key}`)
        return store.delete(key)
      },
    },
  }

  return { port, artifacts, uploads, commits, calls, store }
}
