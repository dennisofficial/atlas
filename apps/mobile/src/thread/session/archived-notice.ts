export const ARCHIVED_NOTICE = 'This session is archived.'
export const ARCHIVED_READ_ONLY_NOTICE = 'Archived sessions are read only.'
export const SANDBOX_REMOVED_NOTICE =
  'The old sandbox is gone. Restore this session to start a fresh sandbox on your next message.'
export const RESTORED_FRESH_NOTICE = 'Restored. Your next message starts a fresh sandbox.'
export const RESTORED_NOTICE = 'Restored. The chat carries on where it stopped.'

export const archivedBannerNoteOf = ({
  restored,
  sandboxRemoved,
}: {
  restored: boolean
  sandboxRemoved: boolean
}): string => {
  if (restored) return sandboxRemoved ? RESTORED_FRESH_NOTICE : RESTORED_NOTICE
  return sandboxRemoved ? SANDBOX_REMOVED_NOTICE : ARCHIVED_READ_ONLY_NOTICE
}
