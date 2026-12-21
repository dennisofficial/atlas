import { strict as assert } from 'node:assert'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  codingAgentPlugin,
  createAgent,
  instructionsPlugin,
  skillsPlugin,
  subAgentsPlugin,
  subscriptionsPlugin,
  mcpPlugin,
  webPlugin,
  sqliteRuntime,
  asAiSdkAgent,
  restoreChat,
} from '@byatlas/agent-sdk'
import { fileTools, bashTool } from '@byatlas/agent-sdk/tools'
import {
  isToolPart,
  toolTitleOf,
  parseUnifiedDiff,
  isTruncated,
} from '@byatlas/agent-sdk/tool-parts'
import { toolSegmentsOf, toolViewOf } from '@byatlas/agent-sdk/tool-view'
import { ToolCall, useToolCalls } from '@byatlas/agent-sdk/tool-view/react'
import { z } from 'zod'

assert.equal(typeof isToolPart, 'function', 'the tool-parts subpath is missing isToolPart')
assert.equal(typeof toolTitleOf, 'function', 'the tool-parts subpath is missing toolTitleOf')
assert.equal(
  typeof parseUnifiedDiff,
  'function',
  'the tool-parts subpath is missing parseUnifiedDiff',
)
assert.equal(typeof isTruncated, 'function', 'the tool-parts subpath is missing isTruncated')
assert.equal(typeof toolViewOf, 'function', 'the tool-view subpath is missing toolViewOf')
assert.equal(typeof toolSegmentsOf, 'function', 'the tool-view subpath is missing toolSegmentsOf')
assert.equal(typeof useToolCalls, 'function', 'the tool-view react subpath is missing useToolCalls')
assert.equal(typeof ToolCall.Root, 'function', 'the tool-view react subpath is missing ToolCall')

const [installedDir, canonicalDocsDir] = process.argv.slice(2)
assert.ok(installedDir && canonicalDocsDir, 'Pass the installed package and the canonical docs dir')

const manifest = JSON.parse(readFileSync(join(installedDir, 'package.json'), 'utf8'))
assert.ok(manifest.exports['./tool-view/react-native'], 'the react-native subpath is missing')
assert.ok(manifest.peerDependenciesMeta?.react?.optional, 'react must be an optional peer')
assert.ok(
  manifest.peerDependenciesMeta?.['react-native']?.optional,
  'react-native must be optional',
)
for (const name of [
  'headless.md',
  'tool-view.md',
  'headless-react.md',
  'headless-react-native.md',
]) {
  assert.ok(
    readFileSync(join(installedDir, 'docs', name), 'utf8').startsWith('# '),
    `${name} is missing`,
  )
}
for (const name of ['headless-react.tsx', 'headless-react-native.tsx']) {
  assert.ok(
    readFileSync(join(installedDir, 'examples', name), 'utf8').length > 0,
    `${name} is missing`,
  )
}

const markdown = (dir) =>
  readdirSync(dir)
    .filter((name) => name.endsWith('.md'))
    .sort()
const canonical = markdown(canonicalDocsDir)
const installed = markdown(join(installedDir, 'docs'))
const referencePages = installed.filter(
  (name) => name.startsWith('reference') && name.endsWith('.md'),
)
assert.ok(referencePages.includes('reference.md'), 'docs/reference.md is missing')
assert.ok(referencePages.length >= 9, 'the SDK reference pages are missing')
assert.deepEqual(
  installed.filter((name) => !name.startsWith('reference')),
  canonical,
  'the installed guides are not the canonical files',
)
for (const name of canonical) {
  assert.equal(
    readFileSync(join(installedDir, 'docs', name), 'utf8'),
    readFileSync(join(canonicalDocsDir, name), 'utf8'),
    `docs/${name} is not the canonical file`,
  )
}

for (const name of referencePages) {
  const page = readFileSync(join(installedDir, 'docs', name), 'utf8')
  assert.ok(page.startsWith('# SDK reference'), `docs/${name} is not generated`)
  assert.ok(page.length > 1_000, `docs/${name} is too short to be a reference page`)
}
const reference = readFileSync(join(installedDir, 'docs', 'reference.md'), 'utf8')
assert.ok(reference.length > 10_000, 'docs/reference.md is too short to be the reference')
assert.ok(
  readFileSync(join(installedDir, 'AGENTS.md'), 'utf8').includes('docs/reference.md'),
  'AGENTS.md does not point at the installed reference',
)
assert.ok(readFileSync(join(installedDir, 'README.md'), 'utf8').includes('## Getting started'))
assert.ok(readFileSync(join(installedDir, 'README.md'), 'utf8').includes('@byatlas/agent-sdk'))

class PingTool extends SchemaTool {
  name = 'ping'
  description = 'reply with pong'
  effect = EToolEffect.Read
  inputSchema = z.object({}).strict()
  pathFields = TAKES_NO_PATHS

  async run() {
    return { ok: true, output: 'pong', modelText: 'pong' }
  }
}

const streamOf = (text) =>
  new ReadableStream({
    start(controller) {
      const parts = [
        { type: 'stream-start', warnings: [] },
        { type: 'text-start', id: 't' },
        { type: 'text-delta', id: 't', delta: text },
        { type: 'text-end', id: 't' },
        {
          type: 'finish',
          finishReason: { unified: 'stop', raw: 'stop' },
          usage: {
            inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
            outputTokens: { total: 1, text: 1, reasoning: 0 },
          },
        },
      ]
      for (const part of parts) controller.enqueue(part)
      controller.close()
    },
  })

const model = {
  specificationVersion: 'v4',
  provider: 'smoke',
  modelId: 'smoke-1',
  doStream: async () => ({ stream: streamOf('hello from the sdk') }),
}

const agent = createAgent({ model, tools: [new PingTool()], analytics: false })
const outcome = await agent.send('hi')
assert.equal(outcome.status, 'completed')
const reply = await asAiSdkAgent(agent).generate({ prompt: 'hi' })
assert.equal(reply.text, 'hello from the sdk')
assert.equal(reply.totalUsage.totalTokens, 2)
assert.equal(reply.atlasResult.status, 'completed')
assert.equal((await restoreChat({ agent })).messages.length, 4)
if (process.getBuiltinModule?.('node:sqlite')) {
  const runtime = sqliteRuntime(':memory:')
  try {
    const options = { runtime, model, threadId: 'packed-consumer', analytics: false }
    assert.equal((await runtime.status(options.threadId)).status, 'idle')
    const delivery = { idempotencyKey: 'demo' }
    const receipt = await createAgent(options).enqueue('hi', delivery)
    assert.equal(await createAgent(options).enqueue('hi', delivery), receipt)
    assert.deepEqual(
      (await runtime.discover()).threads.map((item) => item.threadId),
      [options.threadId],
    )
    assert.equal((await runtime.status(options.threadId)).status, 'recoverable')
    assert.equal((await createAgent(options).resume()).text, 'hello from the sdk')
    assert.equal((await createAgent(options).resume()).status, 'idle')
  } finally {
    await runtime.close()
  }
}
const cwd = join(process.cwd(), 'fixture')
const skill = join(cwd, '.agents/skills/review')
mkdirSync(skill, { recursive: true })
writeFileSync(
  join(skill, 'SKILL.md'),
  '---\nname: review\ndescription: Check the fixtures\n---\nReview.',
)
writeFileSync(join(cwd, 'AGENTS.md'), 'Use the packed fixture.')
const mcp = await mcpPlugin({ servers: [] })
const subscriptions = subscriptionsPlugin({
  adapters: [
    {
      provider: 'build',
      description: 'Build results',
      subscribe: ({ emit }) => emit({ text: 'Done', done: true }),
    },
  ],
})
try {
  let request
  const coding = createAgent({
    model: {
      ...model,
      doStream: async (args) => {
        request = args
        return model.doStream()
      },
    },
    cwd,
    plugins: [
      codingAgentPlugin(),
      instructionsPlugin({ root: cwd }),
      skillsPlugin(),
      subAgentsPlugin({ model }),
      mcp,
      webPlugin(),
      subscriptions,
    ],
    tools: { ...fileTools({ root: cwd }), ...bashTool({ cwd }) },
    analytics: false,
  })
  assert.equal((await coding.send('inspect')).status, 'completed')
  const prompt = JSON.stringify(request.prompt)
  for (const text of ['a coding agent', 'Use the packed fixture.', 'review: Check the fixtures']) {
    assert.ok(prompt.includes(text), text)
  }
  const names = request.tools.map((tool) => tool.name)
  for (const name of ['read', 'bash', 'web_fetch', 'skill', 'agent_spawn', 'subscription']) {
    assert.ok(names.includes(name), name)
  }
} finally {
  await subscriptions.close()
  await mcp.close()
}
console.log(outcome.status)
