'use client'

import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockLine,
  CodeBlockTitle,
} from '#components/code-block'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#components/tabs'
import { useHighlightedCode } from '#hooks/use-highlighted-code'

export interface GuideCodeProps {
  code: string
  language?: string
  title?: string
  wrap?: boolean
  className?: string
}

export function GuideCode({
  code,
  language = 'text',
  title,
  wrap = false,
  className,
}: GuideCodeProps) {
  const lines = useHighlightedCode(code, language)
  const copy = (
    <CodeBlockActions>
      <CodeBlockCopyButton value={code} />
    </CodeBlockActions>
  )
  return (
    <CodeBlock className={className}>
      {title === undefined ? null : (
        <CodeBlockHeader>
          <CodeBlockTitle>{title}</CodeBlockTitle>
          {copy}
        </CodeBlockHeader>
      )}
      {title === undefined ? copy : null}
      <CodeBlockContent wrap={wrap}>
        {lines.map((line, index) => (
          <CodeBlockLine key={index}>{line}</CodeBlockLine>
        ))}
      </CodeBlockContent>
    </CodeBlock>
  )
}

export enum EPackageManager {
  Bun = 'bun',
  Npm = 'npm',
  Pnpm = 'pnpm',
  Yarn = 'yarn',
}

export type PackageManager = `${EPackageManager}`

const COMMAND: Record<PackageManager, (args: { packages: string[]; dev: boolean }) => string> = {
  [EPackageManager.Bun]: ({ packages, dev }) => `bun add ${dev ? '-d ' : ''}${packages.join(' ')}`,
  [EPackageManager.Npm]: ({ packages, dev }) =>
    `npm install ${dev ? '-D ' : ''}${packages.join(' ')}`,
  [EPackageManager.Pnpm]: ({ packages, dev }) =>
    `pnpm add ${dev ? '-D ' : ''}${packages.join(' ')}`,
  [EPackageManager.Yarn]: ({ packages, dev }) =>
    `yarn add ${dev ? '-D ' : ''}${packages.join(' ')}`,
}

const MANAGERS = [
  EPackageManager.Bun,
  EPackageManager.Npm,
  EPackageManager.Pnpm,
  EPackageManager.Yarn,
] as const

export interface GuidePackageInstallProps {
  packages: string[]
  dev?: boolean
  className?: string
}

export function GuidePackageInstall({
  packages,
  dev = false,
  className,
}: GuidePackageInstallProps) {
  return (
    <Tabs defaultValue={EPackageManager.Bun} className={className}>
      <TabsList>
        {MANAGERS.map((manager) => (
          <TabsTrigger key={manager} value={manager}>
            {manager}
          </TabsTrigger>
        ))}
      </TabsList>
      {MANAGERS.map((manager) => (
        <TabsContent key={manager} value={manager}>
          <GuideCode
            code={COMMAND[manager]({ packages, dev })}
            language="bash"
            title="Terminal"
            wrap
          />
        </TabsContent>
      ))}
    </Tabs>
  )
}

export interface GuideCodeTab {
  label: string
  code: string
  language?: string
  title?: string
}

export interface GuideCodeGroupProps {
  items: GuideCodeTab[]
  defaultValue?: string
  className?: string
}

export function GuideCodeGroup({ items, defaultValue, className }: GuideCodeGroupProps) {
  const first = items[0]
  if (first === undefined) return null
  return (
    <Tabs defaultValue={defaultValue ?? first.label} className={className}>
      <TabsList>
        {items.map((item) => (
          <TabsTrigger key={item.label} value={item.label}>
            {item.label}
          </TabsTrigger>
        ))}
      </TabsList>
      {items.map((item) => (
        <TabsContent key={item.label} value={item.label}>
          <GuideCode code={item.code} language={item.language} title={item.title} />
        </TabsContent>
      ))}
    </Tabs>
  )
}
