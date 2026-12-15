import type { SessionSummary } from '@dltech/atlas-protocol'

const dateFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

export const archivedStampOf = (session: SessionSummary): string =>
  session.archivedAt === null ? session.updatedAt : session.archivedAt

export const archivedOnOf = (iso: string): string => {
  const stamp = Date.parse(iso)
  return Number.isNaN(stamp) ? '' : dateFormat.format(new Date(stamp))
}

export const archivedDateOf = (session: SessionSummary): string =>
  archivedOnOf(archivedStampOf(session))
