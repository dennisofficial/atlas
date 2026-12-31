import { useSyncExternalStore } from 'react'

import { collapseHome, type Attachment } from '@dltech/atlas-core'

import { ENoticeTone, notify, NOTICE_WARN_MS } from './notice-store'
import { saveAttachment, type SaveEnvironment } from './save-attachment'

const saving = new Set<string>()
const listeners = new Set<() => void>()

const announce = (): void => {
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const saveKeyOf = (attachment: Attachment): string => {
  const { content, id, name, size } = attachment
  if (content.store === 'upload') return `upload:${content.pathname}`
  if (content.store === 'media') return `media:${content.hash}`
  return `inline:${id}:${name}:${size}`
}

export const useIsSaving = (attachment: Attachment): boolean =>
  useSyncExternalStore(subscribe, () => saving.has(saveKeyOf(attachment)))

export const requestSave = async (args: {
  attachment: Attachment
  environment: SaveEnvironment
}): Promise<void> => {
  const key = saveKeyOf(args.attachment)
  if (saving.has(key)) return
  saving.add(key)
  announce()
  try {
    const path = await saveAttachment(args)
    notify({ text: `saved ${collapseHome({ cwd: path, home: args.environment.home })}` })
  } catch (failure) {
    const reason = failure instanceof Error ? failure.message : String(failure)
    notify({
      text: `could not save ${args.attachment.name}: ${reason}`,
      tone: ENoticeTone.Warn,
      ttlMs: NOTICE_WARN_MS,
    })
  } finally {
    saving.delete(key)
    announce()
  }
}
