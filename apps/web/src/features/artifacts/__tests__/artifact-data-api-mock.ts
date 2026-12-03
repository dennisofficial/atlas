import type { ArtifactDataEntry } from '@dltech/atlas-wire/web'

export const emptyDataEntry: ArtifactDataEntry = {
  key: 'key',
  size: 2,
  updatedAt: '2026-11-10T10:00:00.000Z',
}

export const artifactDataApiMock = {
  artifactDataKeyOf: (ref: string) => `artifact-data:${ref}`,
  artifactDataValueKeyOf: ({ ref, key }: { ref: string; key: string }) =>
    `artifact-data:${ref}:${key}`,
  fetchArtifactData: async () => ({ entries: [] }),
  fetchArtifactDataValue: async () => ({ entry: null }),
  saveArtifactDataValue: async () => ({ entry: emptyDataEntry }),
  deleteArtifactDataValue: async () => ({ deleted: true }),
}
