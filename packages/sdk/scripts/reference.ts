import { isSdkEntryFiles, loadApi } from './reference-program'
import type { ReferenceGroupProse } from './reference-prose-types'
import { renderSymbol } from './reference-symbol'
import { sdkReferencePages, sdkReferenceFile } from './reference-entries'

export { sdkEntryFiles, sdkEntryFilesOf } from './reference-entries'

export type GeneratedReferencePage = {
  readonly slug: string
  readonly title: string
  readonly markdown: string
}

const pageTitle = (title: string): string =>
  title === 'Core' ? '# SDK reference' : `# SDK reference: ${title}`

export const generateReferenceFrom = (args: {
  sources: readonly string[]
  groups: readonly ReferenceGroupProse[]
  complete?: boolean | undefined
  known?: ReadonlySet<string> | undefined
  documentedElsewhere?: ReadonlySet<string> | undefined
}): string => {
  const api = loadApi(args.sources)
  const documented = new Set<string>()
  for (const group of args.groups) {
    for (const entry of group.entries) {
      if (documented.has(entry.name)) throw new Error(`\`${entry.name}\` is documented twice.`)
      documented.add(entry.name)
    }
  }
  if (args.complete === true || isSdkEntryFiles(args.sources)) {
    const known = args.known ?? new Set<string>()
    const missing = [...api.exports.keys()].filter(
      (name) => !documented.has(name) && !known.has(name),
    )
    if (missing.length > 0) {
      throw new Error(`These SDK exports are not in the reference: ${missing.join(', ')}.`)
    }
  }
  const explained = new Set([...api.exports.keys(), ...(args.documentedElsewhere ?? [])])
  return args.groups
    .map((group) =>
      [
        `## ${group.title}`,
        group.intro,
        ...group.entries.map((entry) =>
          renderSymbol({ name: entry.name, prose: entry, api, documented: explained }),
        ),
      ].join('\n\n'),
    )
    .join('\n\n')
}

export const generateReferencePages = (): readonly GeneratedReferencePage[] => {
  const known = new Map<string, Set<string>>()
  const documentedElsewhere = new Set<string>()
  for (const page of sdkReferencePages) {
    const names = known.get(page.source) ?? new Set<string>()
    for (const group of page.groups) {
      for (const entry of group.entries) {
        names.add(entry.name)
        documentedElsewhere.add(entry.name)
      }
    }
    known.set(page.source, names)
  }
  return sdkReferencePages.map((page) => {
    const body = generateReferenceFrom({
      sources: [sdkReferenceFile(page)],
      groups: page.groups,
      complete: true,
      known: known.get(page.source),
      documentedElsewhere,
    })
    return {
      slug: page.slug,
      title: pageTitle(page.title),
      markdown: `${pageTitle(page.title)}\n\n${body}`,
    }
  })
}
