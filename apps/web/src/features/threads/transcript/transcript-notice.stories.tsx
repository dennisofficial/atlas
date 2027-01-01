import { EAuthor, EEntryKind } from '@dltech/atlas-client/transcript'
import { AgentMessage, UserMessage } from '@dltech/atlas-ui/ai/message'
import { contextSummary } from '@dltech/atlas-ui/fixtures/context-summary'
import { cn } from '@dltech/atlas-ui/lib/utils'
import { readingClasses } from '@dltech/atlas-ui/tokens'

import { noticeItemOf } from '../data/transcript-notices'
import { TranscriptMarkdown } from './transcript-markdown'
import { TranscriptNotice } from './transcript-notice'

export default {
  title: 'Threads/Context summary',
  parameters: { layout: 'fullscreen' },
}

const pod = { phase: undefined, sandboxReason: undefined, agent37Status: undefined }

function WrittenLine() {
  const item = noticeItemOf({
    kind: EEntryKind.SummaryWritten,
    key: 'written',
    author: EAuthor.Model,
    text: 'Summary written here',
  })
  return item === null ? null : <TranscriptNotice item={item} now={0} pod={pod} />
}

function Summary({ automatic, text = contextSummary }: { automatic: boolean; text?: string }) {
  const item = noticeItemOf({
    kind: EEntryKind.HistoryCompacted,
    key: 'summary',
    author: EAuthor.Model,
    text,
    automatic,
    compactedEntries: 128,
  })
  if (item === null) return null
  return (
    <div className={cn(readingClasses.measure, 'mx-auto flex flex-col gap-6 px-4 py-6')}>
      <AgentMessage>
        <TranscriptMarkdown>
          The row counts match. Should I include the sample with special characters?
        </TranscriptMarkdown>
      </AgentMessage>
      <UserMessage>
        <TranscriptMarkdown breaks repairDiagrams={false}>
          {
            'Yes. Keep **priority** and [pending] exactly as typed.\nUse the file name `orders_for_review.csv`.'
          }
        </TranscriptMarkdown>
      </UserMessage>
      <TranscriptNotice item={item} now={0} pod={pod} />
      <AgentMessage>
        <TranscriptMarkdown>
          {'I’ll check the remaining cases and attach `orders_for_review.csv` to the review.'}
        </TranscriptMarkdown>
      </AgentMessage>
      <WrittenLine />
      <AgentMessage>
        <TranscriptMarkdown>All 32 rows are in the review.</TranscriptMarkdown>
      </AgentMessage>
    </div>
  )
}

export const Automatic = { render: () => <Summary automatic /> }
export const Manual = { render: () => <Summary automatic={false} /> }
export const Short = { render: () => <Summary automatic={false} text="Kept **all** 32 rows." /> }
