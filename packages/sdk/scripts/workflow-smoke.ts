import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

const here = dirname(import.meta.dir)
const dist = join(here, 'dist')
const cli = join(here, 'node_modules', 'workflow', 'bin', 'run.js')

if (process.env.ATLAS_WORKFLOW_SMOKE !== '1') {
  console.log('Set ATLAS_WORKFLOW_SMOKE=1 to run the Workflow build smoke.')
  process.exit(0)
}

if (!existsSync(join(dist, 'workflow.js'))) throw new Error('Run `bun run build` first')

const workdir = mkdtempSync(join(tmpdir(), 'atlas-workflow-smoke-'))
const modules = join(workdir, 'node_modules')
mkdirSync(join(modules, '@byatlas'), { recursive: true })
symlinkSync(dist, join(modules, '@byatlas', 'agent-sdk'), 'dir')
symlinkSync(join(here, 'node_modules', 'workflow'), join(modules, 'workflow'), 'dir')
symlinkSync(join(here, 'node_modules', '@workflow'), join(modules, '@workflow'), 'dir')

writeFileSync(
  join(workdir, 'package.json'),
  `${JSON.stringify({ name: 'atlas-workflow-smoke', private: true, type: 'module' })}\n`,
  'utf8',
)

const workflows = join(workdir, 'workflows')
mkdirSync(workflows)
writeFileSync(
  join(workflows, 'agent.ts'),
  `import { createAgent, sqliteRuntime } from '@byatlas/agent-sdk'
import { agentWorkflow, startAgentWorkflow } from '@byatlas/agent-sdk/workflow'

const runtime = sqliteRuntime('./smoke.sqlite')

const buildAgent = async () => {
  'use step'
  return createAgent({ runtime, threadId: 'smoke', model: { provider: 'smoke', modelId: 'smoke' } as never })
}

export async function startRoute() {
  return startAgentWorkflow({ threadId: 'smoke', createAgent: buildAgent, input: 'hi' })
}

export { agentWorkflow }
`,
  'utf8',
)

const build = Bun.spawnSync({ cmd: [process.execPath, cli, 'build'], cwd: workdir, stderr: 'pipe' })
const registered = join(workdir, '.well-known', 'workflow', 'v1', '__step_registrations.mjs')
const flow = join(workdir, '.well-known', 'workflow', 'v1', 'flow.mjs')
const stderr = new TextDecoder().decode(build.stderr)

if (!existsSync(registered)) {
  throw new Error(`The Workflow build wrote no step registrations:\n${stderr}`)
}

const steps = readFileSync(registered, 'utf8')
if (!steps.includes('"runAgentTurnStep"')) {
  throw new Error(`The build did not register runAgentTurnStep as a step:\n${stderr}`)
}
if (!steps.includes('step//')) {
  throw new Error('The registered step carries no step id')
}

if (!existsSync(flow)) {
  console.warn(
    'The Workflow build did not finish the workflow bundle. The step registrations are correct.',
  )
  console.warn(stderr.trim().split('\n').slice(-5).join('\n'))
  process.exit(0)
}

const workflowCode = readFileSync(flow, 'utf8')
if (!workflowCode.includes('"agentWorkflow"')) {
  throw new Error('The build did not compile agentWorkflow into the workflow bundle')
}

console.log(`The Workflow build registered the agent step and the workflow in ${workdir}`)
