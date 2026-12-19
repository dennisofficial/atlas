import { generateReferencePages } from '../reference'

export const pages = generateReferencePages()
export const reference = pages.map((page) => page.markdown.trimEnd()).join('\n\n')
export const bodies = pages.map((page) => page.markdown.replace(/^# [^\n]+\n\n/, ''))

export const cellsOf = (row: string): readonly string[] => row.split(/(?<!\\)\|/).slice(1, -1)

export const tables = (markdown: string): readonly string[] =>
  markdown.split('\n\n').filter((block) => block.startsWith('|'))

export const headings = (markdown: string): readonly string[] =>
  markdown.split('\n').filter((line) => line.startsWith('### '))

export const sectionOf = (name: string): string => {
  const start = reference.indexOf(`### ${name}\n`)
  if (start < 0) throw new Error(`No section for \`${name}\`.`)
  const end = reference.indexOf('\n### ', start + 1)
  return reference.slice(start, end < 0 ? undefined : end)
}
