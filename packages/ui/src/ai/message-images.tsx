'use client'

import { FileTextIcon } from 'lucide-react'
import { createContext, useContext } from 'react'

import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '#components/dialog'

export interface MessageImage {
  id: string
  src: string
  alt: string
  path?: string | undefined
}

export interface MessageFile {
  id: string
  name: string
  href?: string | undefined
  onActivate?: (() => void) | undefined
}

export enum EMessageImageSize {
  Thumb = 'thumb',
  Preview = 'preview',
}

const IMAGE_SIZE_CLASS: Record<EMessageImageSize, string> = {
  [EMessageImageSize.Thumb]: 'h-24 w-auto max-w-64 object-cover',
  [EMessageImageSize.Preview]: 'h-auto max-h-80 w-auto max-w-full object-contain',
}

export type MessageImageOpen = (image: MessageImage) => void

const MessageImageOpenContext = createContext<MessageImageOpen | null>(null)

export const MessageImageOpenProvider = MessageImageOpenContext.Provider

const THUMB_BUTTON_CLASS =
  'w-fit overflow-hidden rounded-lg bg-muted ring-1 ring-foreground/10 transition-opacity outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring'

export function MessageImageThumb({
  image,
  size = EMessageImageSize.Thumb,
  onOpen,
}: {
  image: MessageImage
  size?: EMessageImageSize
  onOpen?: MessageImageOpen | undefined
}) {
  const contextOpen = useContext(MessageImageOpenContext)
  const open = onOpen ?? contextOpen
  if (open !== null)
    return (
      <button
        type="button"
        aria-label={`Open ${image.alt}`}
        data-gallery-image={image.id}
        onClick={() => open(image)}
        className={THUMB_BUTTON_CLASS}
      >
        <img src={image.src} alt={image.alt} className={IMAGE_SIZE_CLASS[size]} />
      </button>
    )
  return (
    <Dialog>
      <DialogTrigger
        render={
          <button
            type="button"
            aria-label={`Open ${image.alt}`}
            data-gallery-image={image.id}
            className={THUMB_BUTTON_CLASS}
          />
        }
      >
        <img src={image.src} alt={image.alt} className={IMAGE_SIZE_CLASS[size]} />
      </DialogTrigger>
      <DialogContent className="sm:max-w-[min(90vw,64rem)]">
        <DialogTitle className="sr-only">{image.alt}</DialogTitle>
        <img
          src={image.src}
          alt={image.alt}
          className="max-h-[80vh] w-full rounded-lg object-contain"
        />
      </DialogContent>
    </Dialog>
  )
}

const FILE_CARD_CLASS =
  'flex h-24 w-28 flex-col overflow-hidden rounded-lg bg-muted text-left ring-1 ring-foreground/10'

const FILE_CARD_ACTION_CLASS = `${FILE_CARD_CLASS} transition-opacity outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring`

export function MessageFileCard({ file }: { file: MessageFile }) {
  const content = (
    <>
      <div className="flex min-h-0 flex-1 items-center justify-center text-muted-foreground">
        <FileTextIcon aria-hidden className="size-7" />
      </div>
      <p className="truncate border-t border-foreground/10 px-2 py-1 text-center text-xs text-muted-foreground">
        {file.name}
      </p>
    </>
  )
  const { onActivate } = file
  if (onActivate !== undefined)
    return (
      <button
        type="button"
        data-slot="message-file"
        aria-label={`Open ${file.name}`}
        title={`Open ${file.name}`}
        onClick={() => onActivate()}
        className={FILE_CARD_ACTION_CLASS}
      >
        {content}
      </button>
    )
  if (file.href === undefined)
    return (
      <div data-slot="message-file" title={file.name} className={FILE_CARD_CLASS}>
        {content}
      </div>
    )
  return (
    <a
      data-slot="message-file"
      href={file.href}
      target="_blank"
      rel="noreferrer"
      title={`Open ${file.name}`}
      className={FILE_CARD_ACTION_CLASS}
    >
      {content}
    </a>
  )
}

export interface MessageAttachment {
  id: string
  name: string
  src?: string | undefined
  href?: string | undefined
  onActivate?: (() => void) | undefined
}

export function MessageAttachments({ attachments }: { attachments: readonly MessageAttachment[] }) {
  if (attachments.length === 0) return null
  return (
    <div className="flex flex-wrap justify-end gap-2">
      {attachments.map((attachment) =>
        attachment.src === undefined ? (
          <MessageFileCard
            key={attachment.id}
            file={{
              id: attachment.id,
              name: attachment.name,
              href: attachment.href,
              onActivate: attachment.onActivate,
            }}
          />
        ) : (
          <MessageImageThumb
            key={attachment.id}
            image={{ id: attachment.id, src: attachment.src, alt: attachment.name }}
          />
        ),
      )}
    </div>
  )
}
