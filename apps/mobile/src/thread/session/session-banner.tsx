import { ArchivedBanner } from './archived-banner'
import { UnresolvedSessionBanner } from './unresolved-session-banner'
import type { SessionBanner } from './use-session-banner'

export const SessionBanners = ({
  sessionId,
  banner,
  sandboxRemoved,
}: {
  sessionId: string
  banner: SessionBanner
  sandboxRemoved: boolean
}) => {
  if (!banner.known) {
    return (
      <UnresolvedSessionBanner
        state={banner.state}
        top={banner.top}
        onRetry={banner.onRetrySummary}
      />
    )
  }
  if (!banner.showArchivedBanner) return null
  return (
    <ArchivedBanner
      sessionId={sessionId}
      top={banner.top}
      sandboxRemoved={sandboxRemoved}
      onRestored={banner.onRestored}
    />
  )
}
