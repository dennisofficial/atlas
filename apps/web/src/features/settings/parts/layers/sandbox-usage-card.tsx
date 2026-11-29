'use client'

import Link from 'next/link'
import { ArrowRightIcon } from 'lucide-react'

import { Button } from '@dltech/atlas-ui/components/button'
import { CardRow } from '@dltech/atlas-ui/components/card'
import {
  ESettingsScopeKind,
  sandboxUsageOf,
  type ISandboxUsageRow,
  type TSettingsScopeRef,
} from '@dltech/atlas-client/settings'

import { useSandboxUsage } from '@/features/settings/data/shared/use-sandbox-usage'
import { EQueryState } from '@/lib/use-cloud-query'

import { SettingsCard, SettingsSection } from '../../settings-layout'

const USED_BY_TITLE = 'Used by'

const descriptionOf = (viewer: TSettingsScopeRef): string =>
  viewer.kind === ESettingsScopeKind.Group
    ? 'Projects in this group that set their own value.'
    : 'Scopes below Personal that set their own value.'

function UsageRow({ row }: { row: ISandboxUsageRow }) {
  return (
    <CardRow className="flex-row items-center justify-between">
      <Link href={row.href} className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm">
          <span className="text-link">{row.scopeName}</span> overrides {row.subject}
        </span>
        <span className="text-xs text-muted-foreground">{row.detail}</span>
      </Link>
      <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </CardRow>
  )
}

function Note({ children }: { children: string }) {
  return (
    <CardRow>
      <span className="text-xs text-muted-foreground">{children}</span>
    </CardRow>
  )
}

export function SandboxUsageCard({ viewer }: { viewer: TSettingsScopeRef }) {
  const query = useSandboxUsage()
  if (query.state === EQueryState.Loading) return null
  if (query.state === EQueryState.Failed) {
    return (
      <SettingsSection title={USED_BY_TITLE} description={descriptionOf(viewer)}>
        <SettingsCard>
          <CardRow className="flex-row items-center justify-between">
            <span className="text-sm text-muted-foreground">
              Couldn&apos;t load what uses this.
            </span>
            <Button variant="outline" size="sm" onClick={query.reload}>
              Retry
            </Button>
          </CardRow>
        </SettingsCard>
      </SettingsSection>
    )
  }
  const { rows, footer } = sandboxUsageOf({ usage: query.data, viewer })
  return (
    <SettingsSection title={USED_BY_TITLE} description={descriptionOf(viewer)}>
      <SettingsCard>
        {rows.length === 0 ? <Note>Nothing below overrides these values.</Note> : null}
        {rows.map((row) => (
          <UsageRow key={row.id} row={row} />
        ))}
        {footer === null ? null : <Note>{footer}</Note>}
      </SettingsCard>
    </SettingsSection>
  )
}
