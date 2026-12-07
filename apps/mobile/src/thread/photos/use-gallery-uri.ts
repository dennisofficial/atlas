import type { ApiClient } from '@dltech/atlas-api-router'
import { useEffect, useState } from 'react'

import { useAuth } from '../../auth/auth-provider'
import { EGallerySource, type GalleryPhoto } from './gallery'
import type { Gallery } from './photo-store'

const inFlight = new Map<string, Promise<string | undefined>>()

export const knownGalleryUriOf = (args: {
  gallery: Gallery
  photo: GalleryPhoto
}): string | undefined =>
  args.photo.source.kind === EGallerySource.Ready
    ? args.photo.source.uri
    : args.gallery.uris.get(args.photo.id)

const fetchUriOf = async (args: {
  api: ApiClient
  gallery: Gallery
  photo: GalleryPhoto
}): Promise<string | undefined> => {
  const { source } = args.photo
  if (source.kind === EGallerySource.Ready) return source.uri
  if (source.kind === EGallerySource.Media) {
    if (args.gallery.sessionId === undefined) return undefined
    const reply = await args.api.media.url.query({
      sessionId: args.gallery.sessionId,
      hash: source.hash,
    })
    return reply.url
  }
  if (args.gallery.threadId === undefined) return undefined
  const reply = await args.api.composerUploads.download.mutate({
    threadId: args.gallery.threadId,
    pathname: source.pathname,
  })
  return reply.found ? reply.downloadUrl : undefined
}

const resolveGalleryUri = (args: {
  api: ApiClient
  gallery: Gallery
  photo: GalleryPhoto
}): Promise<string | undefined> => {
  const running = inFlight.get(args.photo.id)
  if (running !== undefined) return running
  const request = fetchUriOf(args)
    .then((uri) => {
      if (uri !== undefined) args.gallery.uris.set(args.photo.id, uri)
      return uri
    })
    .catch(() => undefined)
    .finally(() => inFlight.delete(args.photo.id))
  inFlight.set(args.photo.id, request)
  return request
}

export const useGalleryUri = ({
  gallery,
  photo,
}: {
  gallery: Gallery | undefined
  photo: GalleryPhoto | undefined
}): string | undefined => {
  const { api } = useAuth()
  const known =
    gallery === undefined || photo === undefined ? undefined : knownGalleryUriOf({ gallery, photo })
  const [resolved, setResolved] = useState<{ id: string; uri: string } | undefined>(undefined)

  useEffect(() => {
    if (known !== undefined || gallery === undefined || photo === undefined || api === undefined)
      return undefined
    let cancelled = false
    void resolveGalleryUri({ api, gallery, photo }).then((uri) => {
      if (cancelled || uri === undefined) return
      setResolved({ id: photo.id, uri })
    })
    return () => {
      cancelled = true
    }
  }, [api, gallery, photo, known])

  if (known !== undefined) return known
  return resolved !== undefined && resolved.id === photo?.id ? resolved.uri : undefined
}
