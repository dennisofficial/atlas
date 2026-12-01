import { describe, expect, it } from 'bun:test'

import { BUILT_IN_SKILLS } from '../builtin.generated'

const cloudReference = (): string => {
  const skill = BUILT_IN_SKILLS.find((candidate) => candidate.name === 'atlas')
  const file = skill?.files.find((candidate) => candidate.path === 'references/cloud.md')
  if (file === undefined || !('text' in file)) {
    throw new Error('the built-in atlas skill has no rendered references/cloud.md')
  }
  return file.text
}

describe('the built-in Cloud reference', () => {
  it('puts the loop and the model requests on the agent host, not the sandbox', () => {
    const text = cloudReference()

    expect(text).toContain('The sandbox executes tools, shells, and services')
    expect(text).toContain('The agent host, in Atlas Cloud, runs the loop and the model requests.')
    expect(text).not.toContain('The sandbox runs the harness')
  })

  it('describes one flat home per session and leaves the durable transcript to Atlas Cloud', () => {
    const text = cloudReference()

    expect(text).toContain('`ATLAS_SESSION_DIR` is `ATLAS_HOME`')
    expect(text).toContain('The durable transcript lives in Atlas Cloud, not on the pod.')
    expect(text).not.toContain('sessions/<id>/logs.jsonl')
    expect(text).not.toContain('global `logs.jsonl`')
  })
})
