import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'

import type { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import type { Event } from '@dltech/atlas-core'

import { createAgent } from '../index'
import { skillsPlugin } from '../skills'
import type { WorkspaceFiles } from '../workspace-files'

export type ToolResult = Extract<Event, { type: 'tool-result' }>

export const isToolResult = (event: Event): event is ToolResult => event.type === 'tool-result'

export const workspace = async (): Promise<string> => mkdtemp(join(tmpdir(), 'atlas-skills-'))

export const skillText = (args: {
  name: string
  description: string
  body: string
  extra?: readonly string[]
}): string =>
  [
    '---',
    `name: ${args.name}`,
    `description: ${args.description}`,
    ...(args.extra ?? []),
    '---',
    '',
    args.body,
  ].join('\n')

export const writeSkill = async (args: {
  root: string
  directory?: string
  text: string
}): Promise<string> => {
  const directory = join(args.root, args.directory ?? '')
  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, 'SKILL.md'), args.text)
  return directory
}

export const callSkill = async (args: {
  cwd: string
  input: { name: string; arguments?: string; path?: string }
  directories?: readonly string[]
}): Promise<{ prompt: string; result: ToolResult | undefined; status: ETurnStatus }> => {
  const model = new ScriptedModel([
    { calls: [{ callId: 'c1', name: 'skill', input: args.input }] },
    { text: 'done' },
  ])
  const agent = createAgent({
    cwd: args.cwd,
    model,
    plugins: [
      skillsPlugin(args.directories === undefined ? {} : { directories: args.directories }),
    ],
  })
  const events: Event[] = []
  agent.on('event', (event) => events.push(event.event))

  const outcome = await agent.send('go')

  return {
    prompt: JSON.stringify(model.requests[0]?.assembled ?? {}),
    result: events.find(isToolResult),
    status: outcome.status,
  }
}

export type VirtualFiles = WorkspaceFiles & { touched: readonly string[] }

export const virtualFilesOf = (texts: Readonly<Record<string, string>>): VirtualFiles => {
  const directories = new Set<string>(['/'])
  const files = new Map(Object.entries(texts))
  for (const path of files.keys()) {
    for (let directory = dirname(path); ; directory = dirname(directory)) {
      directories.add(directory)
      if (directory === '/') break
    }
  }
  const known = [...directories, ...files.keys()]
  const touched: string[] = []

  return {
    touched,
    stat: async (path) => {
      touched.push(path)
      const text = files.get(path)
      if (text !== undefined) return { kind: 'file', size: Buffer.byteLength(text) }
      return directories.has(path) ? { kind: 'directory', size: 0 } : undefined
    },
    list: async (path) => {
      touched.push(path)
      const names = known
        .filter((candidate) => candidate !== path && dirname(candidate) === path)
        .map((candidate) => basename(candidate))
      return [...new Set(names)]
    },
    readText: async (path) => {
      touched.push(path)
      const text = files.get(path)
      if (text === undefined) throw new Error(`no file at ${path}`)
      return text
    },
  }
}
