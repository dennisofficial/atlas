import { isSdkEntryFiles, loadApi, sdkEntryFiles } from './reference-program'
import { referenceGroups } from './reference-prose'
import type { ReferenceGroupProse } from './reference-prose-types'
import { renderSymbol } from './reference-symbol'

export const generateReferenceFrom = (args: {
  sources: readonly string[]
  groups: readonly ReferenceGroupProse[]
}): string => {
  const api = loadApi(args.sources)
  const documented = new Set<string>()
  for (const group of args.groups) {
    for (const entry of group.entries) {
      if (documented.has(entry.name)) throw new Error(`\`${entry.name}\` is documented twice.`)
      documented.add(entry.name)
    }
  }
  if (isSdkEntryFiles(args.sources)) {
    const missing = [...api.exports.keys()].filter((name) => !documented.has(name))
    if (missing.length > 0) {
      throw new Error(`These SDK exports are not in the reference: ${missing.join(', ')}.`)
    }
  }
  return args.groups
    .map((group) =>
      [
        `## ${group.title}`,
        group.intro,
        ...group.entries.map((entry) => renderSymbol({ name: entry.name, prose: entry, api })),
      ].join('\n\n'),
    )
    .join('\n\n')
}

export const generateReference = (): string =>
  generateReferenceFrom({ sources: sdkEntryFiles(), groups: referenceGroups })

export { sdkEntryFiles } from './reference-program'
