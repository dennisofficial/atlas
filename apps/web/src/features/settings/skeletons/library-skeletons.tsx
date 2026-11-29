import { CardRow } from '@dltech/atlas-ui/components/card'
import { Skeleton } from '@dltech/atlas-ui/components/skeleton'

import { SettingsCard, SettingsSection, SettingsStack } from '../settings-layout'
import { ERowControl, Line, SettingsRowSkeleton } from './primitives'

export function MemorySearchSkeleton() {
  return <Skeleton className="h-8 w-full rounded-lg sm:w-48" />
}

function MemoryRowSkeleton() {
  return (
    <SettingsRowSkeleton
      media
      lines={2}
      custom={<Skeleton className="size-7 rounded-lg" />}
      titleWidth="w-48"
    />
  )
}

export function MemorySkeleton() {
  return (
    <>
      <SettingsSection title="Scope">
        <CardRow>
          <Skeleton className="h-8 w-full rounded-lg" />
          <Line width="w-64" />
        </CardRow>
      </SettingsSection>
      <SettingsSection title="Memories" actions={<Skeleton className="h-7 w-72 rounded-lg" />}>
        {[0, 1, 2].map((key) => (
          <MemoryRowSkeleton key={key} />
        ))}
      </SettingsSection>
      <SettingsSection title="Danger zone" tone="destructive">
        <SettingsRowSkeleton control={ERowControl.Button} lines={1} />
      </SettingsSection>
    </>
  )
}

export function MemorySheetSkeleton() {
  return (
    <>
      <div className="flex flex-col gap-0.5 pr-8">
        <div className="flex items-center gap-2">
          <Skeleton className="h-5 w-[4.75rem] rounded-full" />
          <Skeleton className="h-4 w-48" />
        </div>
        <Line width="w-full" />
        <Line width="w-40" />
      </div>
      <div className="min-h-0 flex-1">
        <Skeleton className="h-48 w-full rounded-lg" />
      </div>
      <div className="mt-auto flex flex-row justify-between gap-2">
        <Skeleton className="h-7 w-20 rounded-lg" />
        <Skeleton className="h-7 w-16 rounded-lg" />
      </div>
    </>
  )
}

export function ProvidersSkeleton() {
  return (
    <>
      <SettingsStack title="Connected">
        {[0, 1].map((key) => (
          <SettingsCard key={key}>
            <SettingsRowSkeleton control={ERowControl.Button} media lines={1} titleWidth="w-28" />
            <SettingsRowSkeleton badge lines={2} titleWidth="w-48" />
            <SettingsRowSkeleton lines={2} titleWidth="w-40" />
          </SettingsCard>
        ))}
      </SettingsStack>
      <SettingsSection
        title="Add a provider"
        description="Sign in with a plan you already pay for, or add an API key billed by the provider."
      >
        <SettingsRowSkeleton control={ERowControl.Button} media lines={1} titleWidth="w-28" />
        <SettingsRowSkeleton control={ERowControl.Button} media lines={1} titleWidth="w-32" />
      </SettingsSection>
    </>
  )
}

export function SecurityDevicesSkeleton() {
  return (
    <>
      {[0, 1, 2].map((key) => (
        <SettingsRowSkeleton
          key={key}
          media
          badge={key === 0}
          control={key === 0 ? ERowControl.None : ERowControl.Button}
        />
      ))}
    </>
  )
}

export function InstructionsActionsSkeleton() {
  return (
    <>
      <Skeleton className="h-4 w-24" />
      <Skeleton className="size-7 rounded-lg" />
      <Skeleton className="h-7 w-14 rounded-lg" />
    </>
  )
}

export function InstructionsSkeleton() {
  return (
    <div className="flex flex-col">
      <Skeleton className="h-9 w-full rounded-none" />
      <div className="flex flex-col gap-3 py-6">
        <Skeleton className="h-7 w-1/3" />
        {['w-full', 'w-11/12', 'w-4/5', 'w-full', 'w-2/3'].map((width, index) => (
          <Skeleton key={index} className={`h-4 ${width}`} />
        ))}
      </div>
    </div>
  )
}

export function GithubIntegrationSkeleton() {
  return (
    <SettingsRowSkeleton
      media
      badge
      control={ERowControl.Buttons}
      extra={
        <div className="flex gap-x-5 pl-12">
          {['w-28', 'w-28', 'w-28'].map((width, index) => (
            <Skeleton key={index} className={`h-4 ${width}`} />
          ))}
        </div>
      }
    />
  )
}

export function McpListSkeleton() {
  return (
    <>
      {[0, 1].map((key) => (
        <SettingsRowSkeleton key={key} badge control={ERowControl.SwitchMenu} titleWidth="w-28" />
      ))}
    </>
  )
}
