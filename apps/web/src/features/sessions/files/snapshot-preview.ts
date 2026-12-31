'use client'

import { useQuery } from '@tanstack/react-query'

import type { ContextMirrorFile } from '@dltech/atlas-protocol'

import { api, cloudCall } from '@/lib/api-client'

export type SnapshotPreview = { file: ContextMirrorFile; pathname: string }

export const snapshotPreviewKey = (args: { uploadId: string; name: string }) =>
  ['snapshot-preview', args.uploadId, args.name] as const

export const fetchSnapshotPreview = (args: {
  uploadId: string
  name: string
}): Promise<SnapshotPreview> =>
  cloudCall(api.composerUploads.preview.query({ uploadId: args.uploadId, name: args.name }))

export function useSnapshotPreview(args: { uploadId: string; name: string }) {
  return useQuery({
    queryKey: snapshotPreviewKey(args),
    queryFn: () => fetchSnapshotPreview(args),
  })
}
