import { useMemo } from 'react'

import { dateAt, ESchedulePreview, schedulePreviewOf } from '@dltech/atlas-client/routines'
import { FieldDescription } from '@dltech/atlas-ui/components/field'

export function RoutineSchedulePreview({ cron, timezone }: { cron: string; timezone: string }) {
  const preview = useMemo(
    () => schedulePreviewOf({ cron, timezone, from: Date.now() }),
    [cron, timezone],
  )

  if (preview.kind === ESchedulePreview.UnknownCron) {
    return <FieldDescription>Atlas does not understand this schedule yet</FieldDescription>
  }

  if (preview.kind === ESchedulePreview.UnknownTimezone) {
    return (
      <p role="alert" className="text-xs text-destructive">
        {preview.message}
      </p>
    )
  }

  return (
    <>
      <FieldDescription>{preview.summary}</FieldDescription>
      {preview.occurrences.length === 0 ? null : (
        <div className="rounded-md border border-border bg-muted/40 p-2.5 text-xs">
          <p className="mb-1 text-muted-foreground">Next three runs</p>
          {preview.occurrences.map((occurrence) => (
            <p key={occurrence} className="font-mono tabular-nums">
              {dateAt({ iso: occurrence, timeZone: timezone })}
            </p>
          ))}
          {preview.runsPerDay > 1 ? (
            <p className="mt-1.5 text-muted-foreground">{preview.runsPerDay} runs a day</p>
          ) : null}
        </div>
      )}
    </>
  )
}
