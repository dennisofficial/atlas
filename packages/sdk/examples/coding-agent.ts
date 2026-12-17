import { anthropic } from '@ai-sdk/anthropic'
import {
  EToolApproval,
  TOOL_SEARCH_NAME,
  codingAgentPlugin,
  createAgent,
  instructionsPlugin,
  mcpPlugin,
  skillsPlugin,
  subAgentsPlugin,
  webPlugin,
  type McpPlugin,
  type Plugin,
  type ToolApproval,
} from '@byatlas/agent-sdk'
import { bashTool, fileTools } from '@byatlas/agent-sdk/tools'

const root = process.cwd()
const model = anthropic('claude-opus-4-5')
const allowChanges = process.env.ALLOW_CHANGES === '1'

const files = fileTools({ root })
const inspectTools = Object.fromEntries(
  Object.entries(files).filter(([name]) => name === 'read' || name === 'grep' || name === 'glob'),
)

const readOnlyTools = new Set([
  'read',
  'grep',
  'glob',
  'web_search',
  'web_fetch',
  'skill',
  'agent_spawn',
  TOOL_SEARCH_NAME,
])

const policy: ToolApproval = ({ name }) =>
  readOnlyTools.has(name) || allowChanges ? EToolApproval.Approved : EToolApproval.Denied

const mcp: McpPlugin | undefined = process.env.MCP_URL
  ? await mcpPlugin({
      servers: [{ name: 'docs', transport: { kind: 'http', url: process.env.MCP_URL } }],
    })
  : undefined

if (!allowChanges) {
  console.warn(
    'Read-only run. Set ALLOW_CHANGES=1 to authorize writes, shell commands and MCP tools.',
  )
}

const plugins: Plugin[] = [
  codingAgentPlugin(),
  instructionsPlugin(),
  skillsPlugin(),
  subAgentsPlugin({
    model,
    tools: inspectTools,
    systemPrompt: 'Inspect the repository and report findings.',
    maxSteps: 8,
  }),
  webPlugin({ jinaKey: () => process.env.JINA_API_KEY }),
  ...(mcp === undefined ? [] : [mcp]),
]

try {
  const agent = createAgent({
    model,
    cwd: root,
    tools: { ...files, ...bashTool({ cwd: root, timeoutMs: 120_000 }) },
    plugins,
    toolApproval: policy,
    maxSteps: 20,
    timeoutMs: 10 * 60_000,
  })

  const outcome = await agent.send(
    'Run the test suite, then explain the first failure and its smallest fix.',
  )
  console.log(outcome.status)
  console.log(outcome.text)
} finally {
  await mcp?.close()
}
