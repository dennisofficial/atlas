'use client'

import { ShieldIcon } from 'lucide-react'

import { Button } from '@dltech/atlas-ui/components/button'

import type { SitePermission } from '../profile-types'
import { ALWAYS_ALLOWED_PERMISSIONS, PROMPTED_PERMISSIONS, permissionLabelOf } from './permissions'
import {
  LibraryEmpty,
  LibraryLoading,
  LibraryScroll,
  libraryHostOf,
  libraryOriginOf,
  type LibraryListProps,
} from './shared'

type Decision = boolean | undefined

const DECISIONS: ReadonlyArray<{ allowed: boolean | null; label: string }> = [
  { allowed: true, label: 'Allow' },
  { allowed: false, label: 'Block' },
  { allowed: null, label: 'Ask' },
]

const chosen = (decision: boolean | null, value: Decision): boolean =>
  decision === null ? value === undefined : value === decision

function decisionOf(permissions: SitePermission[], origin: string, permission: string): Decision {
  return permissions.find((entry) => entry.origin === origin && entry.permission === permission)
    ?.allowed
}

function DecisionButtons(props: {
  name: string
  value: Decision
  disabled: boolean
  onDecide: (allowed: boolean | null) => void
}) {
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      {DECISIONS.map((decision) => {
        const selected = chosen(decision.allowed, props.value)
        return (
          <Button
            key={decision.label}
            type="button"
            size="row"
            variant={selected ? 'secondary' : 'ghost'}
            aria-label={`${decision.label} ${props.name}`}
            aria-pressed={selected}
            disabled={props.disabled}
            onClick={() => {
              if (selected) return
              props.onDecide(decision.allowed)
            }}
          >
            {decision.label}
          </Button>
        )
      })}
    </div>
  )
}

function otherOriginsOf(permissions: SitePermission[], current: string | undefined) {
  const byOrigin = new Map<string, SitePermission[]>()
  for (const entry of permissions) {
    if (entry.origin === current) continue
    if (ALWAYS_ALLOWED_PERMISSIONS.includes(entry.permission)) continue
    const list = byOrigin.get(entry.origin)
    if (list === undefined) byOrigin.set(entry.origin, [entry])
    else list.push(entry)
  }
  return [...byOrigin.entries()]
    .map(([origin, entries]) => ({
      origin,
      entries: [...entries].sort((left, right) => left.permission.localeCompare(right.permission)),
    }))
    .sort((left, right) => left.origin.localeCompare(right.origin))
}

function PermissionRows(props: {
  origin: string
  permissions: SitePermission[]
  ids: readonly string[]
  busy: boolean
  onDecide: (permission: string, allowed: boolean | null) => void
}) {
  return (
    <ul className="flex flex-col">
      {props.ids.map((permission) => (
        <li
          key={permission}
          className="flex items-center justify-between gap-2 rounded-lg px-2 py-1"
        >
          <span className="min-w-0 flex-1 truncate text-sm" title={permissionLabelOf(permission)}>
            {permissionLabelOf(permission)}
          </span>
          <DecisionButtons
            name={`${permissionLabelOf(permission)} for ${libraryHostOf(props.origin)}`}
            value={decisionOf(props.permissions, props.origin, permission)}
            disabled={props.busy}
            onDecide={(allowed) => props.onDecide(permission, allowed)}
          />
        </li>
      ))}
    </ul>
  )
}

export function PermissionList({ controls, address }: LibraryListProps) {
  const { permissions, busy, act } = controls
  const current = libraryOriginOf(address)
  const others = otherOriginsOf(permissions, current)
  const decide = (origin: string, permission: string, allowed: boolean | null) => {
    void act({ kind: 'permission', origin, permission, allowed })
  }

  if (current === undefined && others.length === 0) {
    if (busy) return <LibraryLoading label="Loading permissions" />
    return (
      <LibraryEmpty
        icon={<ShieldIcon />}
        title="No site permissions"
        description="Open a website, or change a permission you set before, to manage it here."
      />
    )
  }

  return (
    <LibraryScroll label="Site permissions">
      <div className="flex flex-col gap-1 p-1">
        {current === undefined ? (
          <p className="px-2 py-1 text-sm text-muted-foreground">
            This page is not a website, so there is nothing to allow or block for it.
          </p>
        ) : (
          <section className="flex flex-col">
            <h3 className="px-2 pt-1 text-xs font-medium text-muted-foreground">This site</h3>
            <p className="truncate px-2 pb-1 text-sm" title={current}>
              {libraryHostOf(current)}
            </p>
            <PermissionRows
              origin={current}
              permissions={permissions}
              ids={PROMPTED_PERMISSIONS.map((entry) => entry.id)}
              busy={busy}
              onDecide={(permission, allowed) => decide(current, permission, allowed)}
            />
          </section>
        )}
        {others.map((group) => (
          <section key={group.origin} className="flex flex-col">
            <h3
              className="truncate px-2 pt-1 text-xs font-medium text-muted-foreground"
              title={group.origin}
            >
              {libraryHostOf(group.origin)}
            </h3>
            <PermissionRows
              origin={group.origin}
              permissions={permissions}
              ids={group.entries.map((entry) => entry.permission)}
              busy={busy}
              onDecide={(permission, allowed) => decide(group.origin, permission, allowed)}
            />
          </section>
        ))}
        <p className="px-2 pt-1 text-xs text-muted-foreground">
          Ask forgets the choice, so the site asks again the next time it needs the permission.
          Fullscreen and clipboard write are always allowed.
        </p>
      </div>
    </LibraryScroll>
  )
}
