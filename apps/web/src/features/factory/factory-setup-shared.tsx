'use client'

import { Bot } from 'lucide-react'
import Link from 'next/link'
import { useId } from 'react'

import { MERGE_POLICY_OPTIONS } from '@dltech/atlas-client/factory'
import { type EMergePolicy, MAX_OPEN_WORK_LIMIT } from '@dltech/atlas-core'
import type { FactoryRepository } from '@dltech/atlas-protocol'
import { Field, FieldLabel, FieldLegend, FieldSet } from '@dltech/atlas-ui/components/field'
import { Input } from '@dltech/atlas-ui/components/input'
import { NativeSelect, NativeSelectOption } from '@dltech/atlas-ui/components/native-select'
import { cn } from '@dltech/atlas-ui/lib/utils'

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
    <Field orientation="horizontal" className="flex-wrap justify-between gap-x-3 gap-y-2">
      <FieldLabel htmlFor={id} className="min-w-0 flex-col items-start gap-0.5">
        Merge policy
        <span className="text-[13px] font-normal text-foreground/70 wrap-anywhere">
          {repository.repo}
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

export function FactorySetupShared({
  projectId,
  repositories,
  openWorkLimit,
  onPolicyChange,
  onLimitChange,
}: {
  projectId: string
  repositories: readonly FactoryRepository[]
  openWorkLimit: string
  onPolicyChange: (change: { repo: string; policy: EMergePolicy }) => void
  onLimitChange: (limit: string) => void
}) {
  const limitId = useId()
  return (
    <FieldSet className="gap-2.5">
      <FieldLegend variant="label">Shared across jobs</FieldLegend>
      {repositories.length === 0 ? (
        <p className="text-foreground/75">
          This project has no repository, so jobs cannot open pull requests.{' '}
          <Link href={projectRepositoriesHref(projectId)} className="underline underline-offset-2">
            Add a repository
          </Link>
        </p>
      ) : (
        repositories.map((repository) => (
          <MergePolicyField
            key={repository.repo}
            repository={repository}
            onChange={(policy) => onPolicyChange({ repo: repository.repo, policy })}
          />
        ))
      )}
      <Field orientation="horizontal" className="justify-between gap-3">
        <FieldLabel htmlFor={limitId} className="flex-col items-start gap-0.5">
          Open work limit
          <span className="text-[13px] font-normal text-foreground/70">
            Includes work in progress and open PRs.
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
      <p className="flex items-center justify-between gap-2 font-medium">
        Publishes as
        <span className="flex items-center gap-1.5 font-normal">
          <Bot aria-hidden className="size-4" />
          Atlas bot
        </span>
      </p>
    </FieldSet>
  )
}
