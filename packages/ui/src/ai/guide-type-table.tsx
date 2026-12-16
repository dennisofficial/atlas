import { ChevronRightIcon } from 'lucide-react'

import { cn } from '#lib/utils'

export interface GuideTypeMember {
  name: string
  type: string
  description?: string
  required?: boolean
  default?: string
  members?: GuideTypeMember[]
}

export interface GuideTypeTableProps {
  members: GuideTypeMember[]
  className?: string
}

function GuideTypeMemberRow({ member }: { member: GuideTypeMember }) {
  return (
    <div data-slot="guide-type-member" className="py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <code className="font-mono text-sm font-medium text-foreground">{member.name}</code>
        <code className="font-mono text-sm text-muted-foreground">{member.type}</code>
        {member.required === true ? (
          <span className="text-xs font-medium text-destructive">required</span>
        ) : null}
        {member.default === undefined ? null : (
          <span className="text-xs text-muted-foreground">default {member.default}</span>
        )}
      </div>
      {member.description === undefined ? null : (
        <p className="mt-1 text-sm text-muted-foreground">{member.description}</p>
      )}
      {member.members === undefined || member.members.length === 0 ? null : (
        <details className="mt-2 [&[open]>summary>svg]:rotate-90">
          <summary className="flex w-fit cursor-pointer list-none items-center gap-1 text-sm text-muted-foreground [&::-webkit-details-marker]:hidden">
            <ChevronRightIcon className="size-3.5 transition-transform" />
            {member.members.length} properties
          </summary>
          <div className="mt-2 border-s border-border ps-3">
            {member.members.map((child) => (
              <GuideTypeMemberRow key={child.name} member={child} />
            ))}
          </div>
        </details>
      )}
    </div>
  )
}

export function GuideTypeTable({ members, className }: GuideTypeTableProps) {
  return (
    <div
      data-slot="guide-type-table"
      className={cn('divide-y divide-border rounded-lg border border-border px-4', className)}
    >
      {members.map((member) => (
        <GuideTypeMemberRow key={member.name} member={member} />
      ))}
    </div>
  )
}
