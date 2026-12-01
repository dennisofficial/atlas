import { z } from 'zod'

import { EToolEffect, type ToolDeclaration } from '../tool'

export const declaration = (args: {
  name: string
  description?: string
  deferred?: true
  jsonSchema?: unknown
  inputSchema?: z.ZodType
}): ToolDeclaration => ({
  name: args.name,
  description: args.description ?? `${args.name} does something`,
  effect: EToolEffect.Read,
  inputSchema: args.inputSchema ?? z.object({ query: z.string() }),
  ...(args.deferred === true ? { deferred: true as const } : {}),
  ...(args.jsonSchema === undefined ? {} : { jsonSchema: args.jsonSchema }),
})

export const exec = declaration({
  name: 'mcp__posthog__exec',
  description: 'run any PostHog command',
  deferred: true,
  jsonSchema: { type: 'object', properties: { command: { type: 'string' } } },
})

export const meetings = declaration({
  name: 'mcp__wispr-flow__search_meetings',
  description: 'Search meetings and transcripts',
  deferred: true,
})

export const readFile = declaration({ name: 'read', description: 'Read a file' })

export const routine = declaration({
  name: 'routine',
  description: 'Manage routines',
  deferred: true,
})

export const declarations = [readFile, exec, meetings, routine]

export const shownNamesOf = (text: string): readonly string[] =>
  text
    .split('\n\n')
    .slice(1)
    .map((block) => block.split('\n')[0] ?? '')
