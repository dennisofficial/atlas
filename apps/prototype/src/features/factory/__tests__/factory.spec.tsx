import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { activeNavOf } from '../../shell/active-route'
import { EAppNav } from '../../shell/shell-types'
import { move } from '../backlog'
import { Decisions } from '../decisions'
import { EDay, examples, sample } from '../fixtures/factories'
import { Jobs, Reading } from '../results'
import { Setup } from '../setup'

function fixture(day: EDay) {
  const project = examples(day).find((entry) => entry.id === sample)
  if (!project) throw new Error('Missing the sample project')
  return project
}

describe('Factory prototype', () => {
  test('groups decisions from different projects under a dedicated tab', () => {
    expect(activeNavOf('/factory')).toBe(EAppNav.Factory)
    expect(examples(EDay.Overview).filter((p) => p.questions.length)).toHaveLength(2)
  })

  test('setup gives each job a schedule and keeps the first merge manual', () => {
    const project = fixture(EDay.First)
    const html = renderToStaticMarkup(<Setup project={project} save={() => {}} cancel={() => {}} />)
    expect(html).toContain('Dependencies start time')
    expect(html).toContain('Test health start time')
    expect(html).toContain('Needs PostHog')
    expect(html).toContain('Needs PlanetScale')
    expect(Object.values(project.settings.autoMerge)).toEqual([false])
  })

  test('shows every question, but only one set of answers', () => {
    const project = fixture(EDay.Decisions)
    const html = renderToStaticMarkup(
      <Decisions project={project} questions={project.questions} change={() => {}} />,
    )
    expect(project.questions).toHaveLength(3)
    for (const question of project.questions) expect(html).toContain(question.title)
    expect(html.match(/Other answer/g)).toHaveLength(1)
    expect(html).toContain('Use checkout')
  })

  test('presents one KPI per job and never substitutes zero for a missing value', () => {
    const project = fixture(EDay.Normal)
    const html = renderToStaticMarkup(<Jobs project={project} href="/factory?variant=normal" />)
    expect(html.match(/<svg[^>]*role="img"/g)).toHaveLength(3)
    expect(html).toContain('High-severity dependency findings')
    expect(html).not.toContain('Outdated direct dependencies')
    const empty = renderToStaticMarkup(
      <Reading metric={{ name: 'Errors', job: 'Docs', points: [] }} />,
    )
    expect(empty).toContain('No readings yet')
    const first = renderToStaticMarkup(
      <Reading metric={{ name: 'Errors', job: 'Docs', points: [4] }} />,
    )
    expect(first).toContain('4')
    expect(first).not.toContain('<svg')
  })

  test('reordering a filtered list preserves other jobs’ positions', () => {
    const { tasks } = fixture(EDay.Normal)
    const [task, neighbor] = tasks.filter((entry) => entry.job === 'Simplify')
    if (!task || !neighbor) throw new Error('Sample needs two Simplify items')
    const reordered = move({ tasks, task, neighbor })
    expect(reordered[tasks.indexOf(task)]).toBe(neighbor)
    expect(reordered[tasks.indexOf(neighbor)]).toBe(task)
    expect(reordered[1]).toBe(tasks[1])
  })
})
