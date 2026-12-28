import { ChatItem } from '@dltech/atlas-ui/ai/chat'
import { Skeleton } from '@dltech/atlas-ui/components/skeleton'

export function TranscriptLoading() {
  return (
    <div
      role="status"
      aria-label="Loading transcript"
      className="relative flex size-full min-h-0 flex-col overflow-hidden"
    >
      <ChatItem id="loading-user">
        <div className="flex justify-end">
          <Skeleton className="h-9 w-2/3 rounded-2xl" />
        </div>
      </ChatItem>
      <ChatItem id="loading-agent">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-11/12" />
          <Skeleton className="h-4 w-3/5" />
        </div>
      </ChatItem>
    </div>
  )
}
