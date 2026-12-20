import { z } from 'zod'

const bashForegroundOutput = z.object({
  command: z.string(),
  description: z.string(),
  exitCode: z.number(),
  stdout: z.string(),
  stderr: z.string(),
  truncated: z.boolean(),
  timedOut: z.boolean(),
  oomKilled: z.literal(true).optional(),
})

const bashStillRunningOutput = z.object({
  command: z.string(),
  description: z.string(),
  shellId: z.string(),
  backgrounded: z.literal(true),
  timedOut: z.boolean(),
  stdout: z.string(),
  stderr: z.string(),
  truncated: z.boolean(),
})

const bashBackgroundOutput = z.object({
  command: z.string(),
  description: z.string(),
  shellId: z.string(),
  backgrounded: z.literal(true),
  pid: z.number(),
  timeoutMs: z.number().optional(),
  input: z.literal(true).optional(),
})

export const bashOutputSchema = z.union([
  bashForegroundOutput,
  bashStillRunningOutput,
  bashBackgroundOutput,
])

const readTextOutput = z.object({
  path: z.string(),
  lines: z.number(),
  truncated: z.boolean(),
})

const readImageOutput = z.object({
  path: z.string(),
  mediaType: z.string(),
  byteLength: z.number(),
  width: z.number().optional(),
  height: z.number().optional(),
  inlined: z.boolean(),
  cachePath: z.string().optional(),
})

const readFileOutput = z.object({
  path: z.string(),
  mediaType: z.string(),
  byteLength: z.number(),
  inlined: z.boolean(),
})

export const readOutputSchema = z.union([readTextOutput, readImageOutput, readFileOutput])

export const writeOutputSchema = z.object({
  path: z.string(),
  created: z.boolean(),
  bytes: z.number(),
})

export const editOutputSchema = z.object({ path: z.string(), diff: z.string() })

export const grepOutputSchema = z.object({
  pattern: z.string(),
  matches: z.array(z.string()),
  paths: z.array(z.string()),
  truncated: z.boolean(),
})

export const globOutputSchema = z.object({
  pattern: z.string(),
  paths: z.array(z.string()),
  truncated: z.boolean(),
})

export const webSearchOutputSchema = z.object({
  query: z.string(),
  backend: z.string(),
  results: z.array(
    z.object({
      title: z.string(),
      url: z.string(),
      snippet: z.string().optional(),
      content: z.string().optional(),
      publishedAt: z.string().optional(),
    }),
  ),
})

export const webFetchOutputSchema = z.object({
  url: z.string(),
  finalUrl: z.string(),
  title: z.string().optional(),
  bytes: z.number(),
  body: z.string(),
  truncated: z.boolean(),
  contentType: z.string().optional(),
  kind: z.string().optional(),
  redirects: z.array(z.string()).optional(),
  format: z.string(),
  cached: z.boolean(),
  pattern: z.string().optional(),
  matched: z.number().optional(),
})

export const agentSpawnOutputSchema = z.object({
  agentId: z.string(),
  threadId: z.string(),
})
