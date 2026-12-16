import React, { useEffect, useMemo, useState } from 'react'

import type { Attachment } from '@dltech/atlas-core'

import type { ModelSaidEntry } from '../../../store'
import {
  type AttachmentRemoteSource,
  attachmentSourceUrlOf,
  remoteSourceKeyOf,
  remoteSourceOf,
} from '../../attachment-download-store'
import {
  ELinkUrlState,
  LinkUrlProvider,
  type LinkUrlOverrides,
  type LinkUrlState,
} from '../../markdown/link-url-override'
import { AssistantBlock } from './assistant-block'
import { SaidAttachments } from './said-attachments'

export type AttachmentLinkSource = { source: string; remote: AttachmentRemoteSource }

export const attachmentSourcesOf = (attachments: readonly Attachment[]): AttachmentLinkSource[] =>
  attachments.flatMap((attachment) => {
    const source = attachment.source
    if (source === undefined) return []
    const remote = remoteSourceOf({ attachment, allowLive: true })
    return remote === undefined ? [] : [{ source, remote }]
  })

const EMPTY: LinkUrlOverrides = new Map()

const identityOf = (entry: AttachmentLinkSource): string =>
  `${entry.source}\u0000${remoteSourceKeyOf(entry.remote)}`

const identityKeyOf = (attachments: readonly Attachment[]): string =>
  attachmentSourcesOf(attachments).map(identityOf).join('|')

const pendingOf = (wanted: readonly AttachmentLinkSource[]): LinkUrlOverrides =>
  wanted.length === 0
    ? EMPTY
    : new Map(wanted.map((entry) => [entry.source, { kind: ELinkUrlState.Pending } as const]))

const urlsOf = async (wanted: readonly AttachmentLinkSource[]): Promise<LinkUrlOverrides> => {
  const unique = new Map<string, AttachmentRemoteSource>()
  for (const entry of wanted) {
    const key = remoteSourceKeyOf(entry.remote)
    if (!unique.has(key)) unique.set(key, entry.remote)
  }
  const settled = await Promise.all(
    [...unique].map(
      async ([key, remote]): Promise<readonly [string, string | undefined]> => [
        key,
        await attachmentSourceUrlOf(remote),
      ],
    ),
  )
  const ready = new Map(
    settled.filter((pair): pair is readonly [string, string] => pair[1] !== undefined),
  )
  return new Map(
    wanted.map((entry): readonly [string, LinkUrlState] => {
      const url = ready.get(remoteSourceKeyOf(entry.remote))
      return [
        entry.source,
        url === undefined ? { kind: ELinkUrlState.Failed } : { kind: ELinkUrlState.Ready, url },
      ]
    }),
  )
}

type ResolvedUrls = { readonly key: string; readonly overrides: LinkUrlOverrides }

const useStoredUrls = (attachments: readonly Attachment[]): LinkUrlOverrides => {
  const key = identityKeyOf(attachments)
  const pending = useMemo(() => pendingOf(attachmentSourcesOf(attachments)), [key])
  const [resolved, setResolved] = useState<ResolvedUrls | null>(null)

  useEffect(() => {
    const wanted = attachmentSourcesOf(attachments)
    if (wanted.length === 0) return undefined
    let cancelled = false
    void urlsOf(wanted).then((overrides) => {
      if (cancelled) return
      setResolved({ key, overrides })
    })
    return () => {
      cancelled = true
    }
  }, [key])

  return resolved !== null && resolved.key === key ? resolved.overrides : pending
}

export function ModelSaidBlock(props: { entry: ModelSaidEntry; width: number }): React.ReactNode {
  const urls = useStoredUrls(props.entry.attachments ?? [])
  return (
    <LinkUrlProvider value={urls}>
      <AssistantBlock
        text={props.entry.text}
        width={props.width}
        streaming={props.entry.streaming}
        interrupted={props.entry.interrupted}
      />
      <SaidAttachments attachments={props.entry.attachments ?? []} allowLive />
    </LinkUrlProvider>
  )
}
