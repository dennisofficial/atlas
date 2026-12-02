'use client'

import { useState } from 'react'
import { ChevronDownIcon } from 'lucide-react'

import { Button } from '@dltech/atlas-ui/components/button'
import { Card, CardContent } from '@dltech/atlas-ui/components/card'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@dltech/atlas-ui/components/collapsible'
import { Separator } from '@dltech/atlas-ui/components/separator'

import type { RotationItem } from '../threads/data/transcript-items'
import { TranscriptMarkdown } from '../threads/transcript/transcript-markdown'

const RULE = 'h-px min-w-8 flex-1 bg-border'

export function RotationDivider(args: { item: RotationItem; timestamp: string | undefined }) {
  const [open, setOpen] = useState(false)
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="flex w-full min-w-0 flex-col gap-3">
      <div className="flex w-full items-center gap-2">
        <span className={RULE} aria-hidden="true" />
        <CollapsibleTrigger
          render={
            <Button
              size="xs"
              variant="ghost"
              className="min-w-0 shrink font-normal text-muted-foreground"
            />
          }
        >
          <span data-slot="rotation-label" className="truncate">
            {args.item.text}
          </span>
          {args.timestamp === undefined ? null : (
            <span className="tabular-nums text-muted-foreground/70">{args.timestamp}</span>
          )}
          <span className="sr-only">{open ? 'Hide brief' : 'Show brief'}</span>
          <ChevronDownIcon
            aria-hidden="true"
            className={open ? 'rotate-180 transition-transform' : 'transition-transform'}
          />
        </CollapsibleTrigger>
        <span className={RULE} aria-hidden="true" />
      </div>
      <CollapsibleContent>
        <Card>
          {args.item.instructions === undefined ? null : (
            <>
              <CardContent>
                <div className="flex flex-col gap-1">
                  <span className="text-xs font-medium text-muted-foreground">
                    Your instructions
                  </span>
                  <p className="whitespace-pre-wrap">{args.item.instructions}</p>
                </div>
              </CardContent>
              <Separator />
            </>
          )}
          <CardContent>
            <TranscriptMarkdown>{args.item.handoff}</TranscriptMarkdown>
          </CardContent>
        </Card>
      </CollapsibleContent>
    </Collapsible>
  )
}
