'use client'

import {
  entryOfScope,
  ESettingsScopeKind,
  type IScopeEntry,
  isSameSettingsScope,
  settingsHrefAtScope,
  settingsLocationOfPath,
  type TSettingsScopeRef,
} from '@dltech/atlas-client/settings'
import {
  ChevronsUpDownIcon,
  FolderGit2Icon,
  UserIcon,
  UsersIcon,
  type LucideIcon,
} from 'lucide-react'
import { usePathname, useRouter } from 'next/navigation'
import { useState } from 'react'

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@dltech/atlas-ui/components/command'
import { Popover, PopoverContent, PopoverTrigger } from '@dltech/atlas-ui/components/popover'
import { SidebarMenuButton } from '@dltech/atlas-ui/components/sidebar'

import { useScopeDirectory } from './use-scope-directory'

const ICON_OF_KIND: Record<ESettingsScopeKind, LucideIcon> = {
  [ESettingsScopeKind.Personal]: UserIcon,
  [ESettingsScopeKind.Group]: UsersIcon,
  [ESettingsScopeKind.Project]: FolderGit2Icon,
}

const FALLBACK_NAME_OF_KIND: Record<ESettingsScopeKind, string> = {
  [ESettingsScopeKind.Personal]: 'Personal',
  [ESettingsScopeKind.Group]: 'Group',
  [ESettingsScopeKind.Project]: 'Project',
}

const keyOf = (scope: TSettingsScopeRef): string => {
  if (scope.kind === ESettingsScopeKind.Group) return `group:${scope.groupId}`
  if (scope.kind === ESettingsScopeKind.Project) return `project:${scope.projectId}`
  return 'personal'
}

function ScopeTile({ kind }: { kind: ESettingsScopeKind }) {
  const Icon = ICON_OF_KIND[kind]
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
      <Icon className="size-4" />
    </span>
  )
}

function ScopeLines({ name, caption }: { name: string; caption: string }) {
  return (
    <span className="flex min-w-0 flex-col text-left leading-tight">
      <span className="truncate text-sm">{name}</span>
      <span className="truncate text-xs text-muted-foreground">{caption}</span>
    </span>
  )
}

function ScopeSection({
  heading,
  entries,
  current,
  onSelect,
}: {
  heading: string
  entries: readonly IScopeEntry[]
  current: TSettingsScopeRef
  onSelect: (scope: TSettingsScopeRef) => void
}) {
  if (entries.length === 0) return null
  return (
    <CommandGroup heading={heading}>
      {entries.map((entry) => (
        <CommandItem
          key={keyOf(entry.scope)}
          value={keyOf(entry.scope)}
          keywords={[entry.name, entry.detail]}
          data-checked={isSameSettingsScope({ a: entry.scope, b: current })}
          onSelect={() => onSelect(entry.scope)}
        >
          <ScopeTile kind={entry.scope.kind} />
          <ScopeLines name={entry.name} caption={entry.detail} />
        </CommandItem>
      ))}
    </CommandGroup>
  )
}

export function ScopeSwitcher({
  scope,
  onNavigate,
}: {
  scope: TSettingsScopeRef
  onNavigate?: (() => void) | undefined
}) {
  const [open, setOpen] = useState(false)
  const router = useRouter()
  const pathname = usePathname()
  const { directory } = useScopeDirectory()
  const entry = entryOfScope({ directory, scope })

  const handleSelect = (target: TSettingsScopeRef) => {
    setOpen(false)
    onNavigate?.()
    router.push(settingsHrefAtScope({ from: settingsLocationOfPath(pathname), to: target }))
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<SidebarMenuButton size="lg" aria-label="Switch settings scope" />}>
        <ScopeTile kind={scope.kind} />
        <ScopeLines
          name={entry?.name ?? FALLBACK_NAME_OF_KIND[scope.kind]}
          caption={entry?.caption ?? ''}
        />
        <ChevronsUpDownIcon className="ml-auto text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80">
        <Command>
          <CommandInput placeholder="Search scopes" aria-label="Search scopes" />
          <CommandList>
            <CommandEmpty>No scope matches.</CommandEmpty>
            <ScopeSection
              heading="Personal"
              entries={[directory.personal]}
              current={scope}
              onSelect={handleSelect}
            />
            <ScopeSection
              heading="Groups"
              entries={directory.groups}
              current={scope}
              onSelect={handleSelect}
            />
            <ScopeSection
              heading="Projects"
              entries={directory.projects}
              current={scope}
              onSelect={handleSelect}
            />
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
