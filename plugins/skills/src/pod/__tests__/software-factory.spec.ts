import { describe, expect, it } from 'bun:test'

import { composeJobPrompt, EJobKind, EMergePolicy, JOB_TEMPLATES } from '@dltech/atlas-core'

import { resolveSkillShadowing } from '../../core/precedence'
import { ESkillOrigin } from '../../core/spec'
import { BUILT_IN_SKILLS } from '../builtin.generated'

const NAME = 'software-factory'

const text = BUILT_IN_SKILLS.find((skill) => skill.name === NAME)?.text ?? ''

describe('the built-in software factory skill', () => {
  it('has a section for each job the factory offers', () => {
    for (const template of JOB_TEMPLATES) {
      expect(text).toContain(`### Job: ${template.name}\n`)
    }
  })

  it('has the parts the prompt of a run points at', () => {
    const prompt = composeJobPrompt({
      kind: EJobKind.Docs,
      name: 'Docs',
      instructions: '',
      repositories: [{ repo: 'acme/shop', policy: EMergePolicy.WhenGreen }],
      openWorkLimit: 3,
    })

    expect(prompt).toContain(`\`${NAME}\``)
    expect(prompt).toContain('Follow "Auto-merge" in the skill.')
    expect(text).toContain('**Auto-merge.**')
  })

  it('records the KPI with the tool', () => {
    expect(text).toContain('`routine_kpi`')
    expect(text).not.toContain('kpis.json')
  })

  it('gives way to a skill of the same name from the operator or the repository', () => {
    const builtIn = { name: NAME, origin: ESkillOrigin.BuiltIn, warnings: [] }

    for (const origin of [ESkillOrigin.CloudUser, ESkillOrigin.Repo]) {
      const own = { name: NAME, origin, warnings: [] }
      expect(resolveSkillShadowing([own, builtIn]).kept).toEqual([own])
      expect(resolveSkillShadowing([builtIn, own]).kept).toEqual([own])
    }
  })
})
