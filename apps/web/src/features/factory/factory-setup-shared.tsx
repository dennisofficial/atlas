'use client'

import { Bot } from 'lucide-react'
import Link from 'next/link'
import { Fragment, useId } from 'react'

import { type FactorySetupConflicts, MERGE_POLICY_OPTIONS } from '@dltech/atlas-client/factory'
import { type EMergePolicy, MAX_OPEN_WORK_LIMIT } from '@dltech/atlas-core'
import type { FactoryRepository } from '@dltech/atlas-protocol'
import { Field, FieldLabel, FieldLegend, FieldSet } from '@dltech/atlas-ui/components/field'
import { Input } from '@dltech/atlas-ui/components/input'
import { NativeSelect, NativeSelectOption } from '@dltech/atlas-ui/components/native-select'
import { cn } from '@dltech/atlas-ui/lib/utils'

import { FactoryConflictNote } from './factory-conflict-note'
import { projectRepositoriesHref } from './factory-href'
import { TOUCH_CONTROL_CLASS, TOUCH_SELECT_CLASS } from './factory-touch'

function MergePolicyField({
  repository,
  onChange,
}: {
  repository: FactoryRepository
  onChange: (policy: EMergePolicy) => void
}) {
  const id = useId()
  return (
    <Field orientation="horizontal" className="flex-wrap justify-between">
      <FieldLabel htmlFor={id} className="min-w-0">
        <span className="flex min-w-0 flex-col items-start gap-0.5">
          Merge policy
          <span className="text-[13px] font-normal text-foreground/70 wrap-anywhere">
            {repository.repo}
          </span>
        </span>
      </FieldLabel>
      <NativeSelect
        id={id}
        className={TOUCH_SELECT_CLASS}
        value={repository.policy}
        onChange={(event) => {
          const chosen = MERGE_POLICY_OPTIONS.find((entry) => entry.value === event.target.value)
          if (chosen !== undefined) onChange(chosen.value)
        }}
      >
        {MERGE_POLICY_OPTIONS.map((option) => (
          <NativeSelectOption key={option.value} value={option.value}>
            {option.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </Field>
  )
}

function NoRepositoryNote({ projectId, turningOn }: { projectId: string; turningOn: boolean }) {
  return (
    <p className="text-foreground/75">
      Without a repository the jobs have nothing to maintain.{' '}
      {turningOn ? 'Connect one to turn the factory on. ' : null}
      <Link href={projectRepositoriesHref(projectId)} className="underline underline-offset-2">
        Connect a repository
      </Link>
    </p>
  )
}

export function FactorySetupShared({
  projectId,
  turningOn,
  conflicts,
  repositories,
  openWorkLimit,
  onPolicyChange,
  onLimitChange,
}: {
  projectId: string
  turningOn: boolean
  conflicts: FactorySetupConflicts
  repositories: readonly FactoryRepository[]
  openWorkLimit: string
  onPolicyChange: (change: { repo: string; policy: EMergePolicy }) => void
  onLimitChange: (limit: string) => void
}) {
  const limitId = useId()
  return (
    <FieldSet>
      <FieldLegend variant="label">Shared across jobs</FieldLegend>
      <div className="flex flex-col gap-2.5">
        {repositories.length === 0 ? (
          <NoRepositoryNote projectId={projectId} turningOn={turningOn} />
        ) : (
          repositories.map((repository) => (
            <Fragment key={repository.repo}>
              <MergePolicyField
                repository={repository}
                onChange={(policy) => onPolicyChange({ repo: repository.repo, policy })}
              />
              {conflicts.repositories.has(repository.repo) ? <FactoryConflictNote /> : null}
            </Fragment>
          ))
        )}
        <Field orientation="horizontal" className="justify-between">
          <FieldLabel htmlFor={limitId}>
            <span className="flex flex-col items-start gap-0.5">
              Open work limit
              <span className="text-[13px] font-normal text-foreground/70">
                Includes work in progress and open PRs.
              </span>
            </span>
          </FieldLabel>
          <Input
            id={limitId}
            type="number"
            className={cn('w-20', TOUCH_CONTROL_CLASS)}
            min={1}
            max={MAX_OPEN_WORK_LIMIT}
            placeholder="None"
            value={openWorkLimit}
            onChange={(event) => onLimitChange(event.target.value)}
          />
        </Field>
        {conflicts.openWorkLimit ? <FactoryConflictNote /> : null}
        <p className="flex items-center justify-between gap-2 font-medium">
          Publishes as
          <span className="flex items-center gap-1.5 font-normal">
            <Bot aria-hidden className="size-4" />
            Atlas bot
          </span>
        </p>
      </div>
    </FieldSet>
  )
}
