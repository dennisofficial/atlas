import { expect, test } from 'bun:test'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import {
  codingAgentPlugin,
  createAgent,
  subAgentsPlugin,
  webPlugin,
  type CreateAgentOptions,
} from '../index'
import { bashTool, fileTools } from '../prebuilt'

const requestOf = async (options: Omit<CreateAgentOptions, 'model'>) => {
  const model = new ScriptedModel([{ text: 'done' }])
  await createAgent({ model, analytics: false, ...options }).send('Explain this.')
  return { text: JSON.stringify(model.requests[0]?.assembled), tools: model.requests[0]?.tools }
}

test('coding guidance is opt-in and does not grant tools or assume host facilities', async () => {
  expect((await requestOf({})).text).not.toContain('a coding agent')
  const { text, tools } = await requestOf({
    plugins: [codingAgentPlugin()],
    systemPrompt: 'Report in French.',
  })
  expect(tools).toHaveLength(0)
  expect(text).toContain('Report in French.')
  expect(text).toContain('a coding agent')
  expect(text).toContain('Distinguish observations from assumptions.')
  expect(text).not.toMatch(/\bbash\b|\bgrep\b|\bskill\b|agent_spawn|sub-agent|push|Atlas Cloud/)
})

test('one coding plugin reflects each agent’s active tools independently', async () => {
  const plugins = [codingAgentPlugin()]
  const root = process.cwd()
  const files = fileTools({ root })
  const { text } = await requestOf({ plugins, tools: { ...files, ...bashTool({ cwd: root }) } })
  expect(text).toContain('read, grep and glob')
  expect(text).toContain('write, edit and multi_edit')
  expect(text).toContain('Use bash')
  expect(text).toContain('Prefer a recoverable action')
  expect(text).not.toMatch(/open a draft|agent_spawn/)
  const read = files['read']
  if (!read) throw new Error('Expected a read tool')
  const readOnly = await requestOf({ plugins, tools: { read } })
  expect(readOnly.text).toContain('Use read')
  expect(readOnly.text).not.toMatch(/\bgrep\b|\bglob\b|\bedit\b|\bbash\b/)
})

test('tool guidance includes plugin tools but not a hosted browser', async () => {
  const { text } = await requestOf({
    plugins: [codingAgentPlugin(), webPlugin(), subAgentsPlugin({ model: new ScriptedModel([]) })],
  })
  expect(text).toContain('agent_spawn')
  expect(text).toContain('web_fetch')
  expect(text).not.toMatch(/agent-browser|\bbash\b/)
})
