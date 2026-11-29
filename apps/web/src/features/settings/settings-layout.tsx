'use client'

import { useId, type ReactNode } from 'react'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@dltech/atlas-ui/components/alert-dialog'
import { Button } from '@dltech/atlas-ui/components/button'
import { Card, CardFooter, CardRow } from '@dltech/atlas-ui/components/card'
import { Label } from '@dltech/atlas-ui/components/label'
import { cn } from '@dltech/atlas-ui/lib/utils'

import { PageHeaderActions } from './shell/page-header'

export function SettingsPage({ actions, children }: { actions?: ReactNode; children: ReactNode }) {
  return (
    <>
      {actions ? <PageHeaderActions>{actions}</PageHeaderActions> : null}
      {children}
    </>
  )
}

function SectionHeader({
  id,
  title,
  description,
  actions,
}: {
  id: string
  title?: string | undefined
  description?: ReactNode
  actions?: ReactNode
}) {
  if (title === undefined && !actions) return null
  return (
    <CardRow>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {title === undefined ? null : (
            <h2 id={id} className="text-sm leading-snug font-medium">
              {title}
            </h2>
          )}
          {description ? <div className="text-sm text-muted-foreground">{description}</div> : null}
        </div>
        {actions ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
        ) : null}
      </div>
    </CardRow>
  )
}

export function SettingsSection({
  title,
  description,
  actions,
  footer,
  tone,
  children,
}: {
  title?: string
  description?: ReactNode
  actions?: ReactNode
  footer?: ReactNode
  tone?: 'default' | 'destructive'
  children?: ReactNode
}) {
  const headingId = useId()
  return (
    <Card
      variant="list"
      tone={tone}
      {...(title === undefined ? {} : { role: 'region', 'aria-labelledby': headingId })}
    >
      <SectionHeader id={headingId} title={title} description={description} actions={actions} />
      {children}
      {footer ? <CardFooter className="justify-end">{footer}</CardFooter> : null}
    </Card>
  )
}

export function SettingsStack({
  title,
  description,
  actions,
  children,
}: {
  title: string
  description?: ReactNode
  actions?: ReactNode
  children: ReactNode
}) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex max-w-prose min-w-0 flex-col gap-1">
          <h2 id={headingId} className="text-sm leading-snug font-medium">
            {title}
          </h2>
          {description ? <div className="text-sm text-muted-foreground">{description}</div> : null}
        </div>
        {actions ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
        ) : null}
      </div>
      <div className="flex flex-col gap-4">{children}</div>
    </section>
  )
}

export function SettingsCard({
  className,
  footer,
  tone,
  size,
  children,
}: {
  className?: string
  footer?: ReactNode
  tone?: 'default' | 'destructive'
  size?: 'default' | 'sm'
  children: ReactNode
}) {
  return (
    <Card variant="list" tone={tone} size={size} className={className}>
      {children}
      {footer ? <CardFooter className="justify-end">{footer}</CardFooter> : null}
    </Card>
  )
}

export enum ERowLayout {
  Inline = 'inline',
  Field = 'field',
}

export function SettingsRow({
  title,
  description,
  htmlFor,
  media,
  control,
  layout = ERowLayout.Inline,
  children,
  className,
}: {
  title: ReactNode
  description?: ReactNode
  htmlFor?: string
  media?: ReactNode
  control?: ReactNode
  layout?: ERowLayout
  children?: ReactNode
  className?: string
}) {
  const field = layout === ERowLayout.Field
  return (
    <CardRow className={className}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {media ? <div className="flex shrink-0 items-center">{media}</div> : null}
        <div className="flex min-w-48 flex-1 flex-col gap-1">
          {htmlFor ? (
            <Label htmlFor={htmlFor}>{title}</Label>
          ) : (
            <div className="flex items-center gap-2 text-sm leading-snug font-medium">{title}</div>
          )}
          {description ? (
            <div className="max-w-prose text-sm text-muted-foreground">{description}</div>
          ) : null}
        </div>
        {control ? (
          <div
            className={cn(
              'flex max-w-full min-w-0 flex-wrap items-center gap-2',
              field && 'w-full sm:w-80',
            )}
          >
            {control}
          </div>
        ) : null}
      </div>
      {children}
    </CardRow>
  )
}

export function FileChip({ children }: { children: ReactNode }) {
  return (
    <code className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
      {children}
    </code>
  )
}

export function UnsavedHint({ visible }: { visible: boolean }) {
  if (!visible) return null
  return <span className="mr-auto text-sm text-muted-foreground">Unsaved changes</span>
}

export function SaveFooter({
  dirty,
  onDiscard,
  onSave,
  saveLabel = 'Save',
}: {
  dirty: boolean
  onDiscard: () => void
  onSave: () => void
  saveLabel?: string
}) {
  return (
    <>
      {dirty ? (
        <Button variant="ghost" size="sm" onClick={onDiscard}>
          Discard
        </Button>
      ) : null}
      <Button size="sm" disabled={!dirty} onClick={onSave}>
        {saveLabel}
      </Button>
    </>
  )
}

export type DangerAction = {
  title: string
  description: string
  buttonLabel: string
  confirmTitle: string
  confirmDescription: string
  onConfirm?: () => void
}

export function DangerZone({ actions }: { actions: DangerAction[] }) {
  return (
    <SettingsSection title="Danger zone" tone="destructive">
      {actions.map((action) => (
        <SettingsRow
          key={action.title}
          title={action.title}
          description={action.description}
          control={
            <AlertDialog>
              <AlertDialogTrigger render={<Button variant="outline" size="sm" />}>
                {action.buttonLabel}
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{action.confirmTitle}</AlertDialogTitle>
                  <AlertDialogDescription>{action.confirmDescription}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction variant="destructive" onClick={action.onConfirm}>
                    {action.buttonLabel}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          }
        />
      ))}
    </SettingsSection>
  )
}

export function Mono({ className, children }: { className?: string; children: ReactNode }) {
  return <span className={cn('font-mono text-xs tabular-nums', className)}>{children}</span>
}
