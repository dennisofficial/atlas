import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import {
  createAgent,
  instructionsPlugin,
  skillsPlugin,
  type WorkspaceFiles,
} from '@byatlas/agent-sdk'
import { tool } from 'ai'
import { posix } from 'node:path'
import { z } from 'zod'

const provider = createOpenAICompatible({
  name: 'workspace',
  baseURL: process.env.MODEL_BASE_URL ?? 'http://127.0.0.1:8080/v1',
  ...(process.env.MODEL_API_KEY ? { apiKey: process.env.MODEL_API_KEY } : {}),
  includeUsage: true,
})

const model = provider.chatModel(process.env.MODEL_ID ?? 'qwen3')

const workspaceRoot = '/workspace'

const workspaceSource: Record<string, string> = {
  '/workspace/.git/HEAD': 'ref: refs/heads/main\n',
  '/workspace/AGENTS.md': [
    '# Demo repository',
    '',
    '- Run `bun test` before you push.',
    '- Write commit messages in the imperative.',
    '- Keep every guide under 300 lines.',
  ].join('\n'),
  '/workspace/apps/web/AGENTS.md': [
    '# Web app',
    '',
    '- The web app reads the release version from `src/version.ts`.',
    '- Never hard-code the release date in a component.',
  ].join('\n'),
  '/workspace/apps/web/src/page.ts': 'export const releasePage = true\n',
  '/workspace/.agents/skills/release/SKILL.md': [
    '---',
    'name: release',
    'description: Prepare a release for the current repository.',
    'when_to_use: The operator names a version to ship.',
    '---',
    '',
    'Run the release checklist for $ARGUMENTS.',
    'Read references/checklist.md before you tag.',
  ].join('\n'),
  '/workspace/.agents/skills/release/references/checklist.md': [
    '# Release checklist',
    '',
    '1. Run the test suite.',
    '2. Update the changelog.',
    '3. Tag the release.',
  ].join('\n'),
}

const insideWorkspace = (path: string): boolean =>
  path === workspaceRoot || path.startsWith(`${workspaceRoot}/`)

const directoriesOf = (paths: readonly string[]): ReadonlySet<string> => {
  const directories = new Set<string>([workspaceRoot])
  for (const path of paths) {
    let parent = posix.dirname(path)
    while (parent !== workspaceRoot && insideWorkspace(parent)) {
      directories.add(parent)
      parent = posix.dirname(parent)
    }
  }
  return directories
}

const workspaceFiles = (source: Readonly<Record<string, string>>): WorkspaceFiles => {
  const files = new Map(Object.entries(source))
  const directories = directoriesOf([...files.keys()])

  const checked = (path: string): string => {
    const target = posix.normalize(path)
    if (!insideWorkspace(target)) throw new Error(`${path} is outside ${workspaceRoot}`)
    return target
  }

  return {
    stat: async (path) => {
      const target = checked(path)
      const text = files.get(target)
      if (text !== undefined) {
        return { kind: 'file', size: Buffer.byteLength(text, 'utf8') }
      }
      return directories.has(target) ? { kind: 'directory', size: 0 } : undefined
    },
    list: async (path) => {
      const target = checked(path)
      if (!directories.has(target)) throw new Error(`no directory at ${target}`)
      const names = new Set<string>()
      for (const candidate of [...directories, ...files.keys()]) {
        if (candidate === target || posix.dirname(candidate) !== target) continue
        names.add(posix.basename(candidate))
      }
      return [...names].sort()
    },
    readText: async (path) => {
      const target = checked(path)
      const text = files.get(target)
      if (text === undefined) throw new Error(`no file at ${target}`)
      return text
    },
  }
}

const files = workspaceFiles(workspaceSource)

const read = tool({
  description: 'Read one text file from the workspace. Pass an absolute path.',
  inputSchema: z.object({ path: z.string().min(1) }),
  execute: async ({ path }) => files.readText(posix.resolve(workspaceRoot, path)),
})

const agent = createAgent({
  model,
  cwd: workspaceRoot,
  tools: { read },
  plugins: [instructionsPlugin({ files }), skillsPlugin({ files })],
  maxSteps: 6,
  timeoutMs: 30_000,
  systemPrompt: [
    'You are the release assistant for this repository.',
    'Load a skill when its description matches the request.',
    'Read a file before you describe what it does.',
    'Answer in at most two sentences.',
  ].join('\n'),
})

const result = await agent.send(
  'Load the release skill for 3.4.0. Read /workspace/apps/web/src/page.ts. What must I check before tagging?',
)

if (result.status === 'failed') throw new Error(result.message)
if (result.status !== 'completed') throw new Error(`Turn ended: ${result.status}`)

console.log(result.status)
console.log(result.text ?? '(no text)')

for (const row of await agent.history()) {
  if (row.type === 'context-loaded') console.log('context', row.slot, row.key)
  if (row.type === 'tool-called') console.log('called', row.name, JSON.stringify(row.input))
  if (row.type === 'tool-result') {
    console.log(
      'result',
      row.name,
      row.error?.message ?? row.modelText ?? JSON.stringify(row.output),
    )
  }
}
