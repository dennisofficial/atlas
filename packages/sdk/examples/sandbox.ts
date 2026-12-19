import { anthropic } from '@ai-sdk/anthropic'
import { HostSandbox } from 'eve/sandbox/host'
import { createAgent, instructionsPlugin, skillsPlugin } from '@byatlas/agent-sdk'
import { createSandboxSession, local, sandboxTools, unprivileged } from '@byatlas/agent-sdk/sandbox'
import { fromEveSandbox } from '@byatlas/agent-sdk/sandbox/eve'
import { vercelSandbox } from '@byatlas/agent-sdk/sandbox/vercel'

const workspace = process.env.SANDBOX_WORKSPACE ?? process.cwd()

const provider =
  process.env.SANDBOX_KIND === 'vercel'
    ? vercelSandbox({
        image: 'vercel/sandbox/universal',
        env: { NODE_ENV: 'production' },
        persistent: true,
      })
    : process.env.SANDBOX_KIND === 'eve'
      ? fromEveSandbox(HostSandbox.environment({ cwd: workspace }))
      : process.env.SANDBOX_KIND === 'unprivileged'
        ? unprivileged({
            uid: Number(process.env.SANDBOX_UID ?? 1000),
            gid: Number(process.env.SANDBOX_GID ?? 1000),
            workspaceRoot: workspace,
            env: { PATH: '/usr/local/bin:/usr/bin:/bin', HOME: workspace },
          })
        : local({ workspaceRoot: workspace })

const sandbox = createSandboxSession({ provider, sessionId: 'main', workspaceDirectory: workspace })
const tools = sandboxTools({ sandbox, timeoutMs: 120_000 })

const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  cwd: workspace,
  sandbox,
  tools,
  plugins: [instructionsPlugin({ sandbox }), skillsPlugin({ sandbox })],
  maxSteps: 20,
  timeoutMs: 10 * 60_000,
})

try {
  const result = await agent.send('List the workspace and run the test suite.')
  console.log(result.status)
  console.log(result.text)
} finally {
  await agent.close?.()
}
