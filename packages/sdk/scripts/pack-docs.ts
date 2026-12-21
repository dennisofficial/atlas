import { existsSync } from 'node:fs'
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { generateReferencePages, type GeneratedReferencePage } from './reference'

const here = dirname(fileURLToPath(import.meta.url))
const packageDir = join(here, '..')

const exampleLink = /\.\.\/examples\/((?:[\w-]+\/)*[\w.-]+\.(?:ts|tsx|json|txt))(?=[)#])/g

export const agentsInstructions = `# @byatlas/agent-sdk

The guides in \`docs/\` and the generated \`docs/reference*.md\` pages document the version of this package installed here.

- Read \`docs/README.md\` for the guides index and \`docs/reference.md\` for every core export, its signature and its options. The other entry points have their own page: \`docs/reference-tools.md\`, \`docs/reference-sandbox.md\`, \`docs/reference-sandbox-vercel.md\`, \`docs/reference-sandbox-eve.md\`, \`docs/reference-workflow.md\`, \`docs/reference-remote.md\`, \`docs/reference-folder.md\` and \`docs/reference-chat.md\`.
- Prefer these installed files over the website or the source repository when the installed version is what you code against.
- For a tool-call UI, read \`docs/headless.md\` for the view model and the entry points, then \`docs/headless-react.md\` or \`docs/headless-react-native.md\` for the parts.
- Choose a cookbook from \`docs/README.md#cookbooks\`. Append the blocks in order to the files named in the steps.
- For a runnable starting point, follow “See a working example” at the end. Copy the linked file from \`examples/\`, or the full directory for a multi-file example.
`

export const referencedExamples = (docs: readonly string[]): readonly string[] =>
  [
    ...new Set(
      docs.flatMap((body) =>
        [...body.matchAll(exampleLink)].flatMap((match) => (match[1] ? [match[1]] : [])),
      ),
    ),
  ].sort()

export const referenceFileOf = (page: GeneratedReferencePage): string =>
  `${page.markdown.replace(/\n+$/, '')}\n`

export const packDocs = async (paths: {
  docs: string
  examples: string
  dist: string
  references: () => readonly GeneratedReferencePage[]
}): Promise<{ docs: readonly string[]; examples: readonly string[] }> => {
  const docNames = (await readdir(paths.docs)).filter((name) => name.endsWith('.md')).sort()
  const bodies = await Promise.all(docNames.map((name) => readFile(join(paths.docs, name), 'utf8')))
  const distDocs = join(paths.dist, 'docs')
  const distExamples = join(paths.dist, 'examples')
  await mkdir(distDocs, { recursive: true })
  await mkdir(distExamples, { recursive: true })
  await Promise.all(
    docNames.map((name, index) => writeFile(join(distDocs, name), bodies[index] ?? '', 'utf8')),
  )
  const references = paths.references()
  await Promise.all(
    references.map((page) =>
      writeFile(join(distDocs, `${page.slug}.md`), referenceFileOf(page), 'utf8'),
    ),
  )
  const examples = referencedExamples(bodies)
  const missing = examples.filter((name) => !existsSync(join(paths.examples, name)))
  if (missing.length > 0) {
    throw new Error(`The SDK docs link to missing examples: ${missing.join(', ')}.`)
  }
  await Promise.all(
    examples.map(async (name) => {
      const destination = join(distExamples, name)
      await mkdir(dirname(destination), { recursive: true })
      await copyFile(join(paths.examples, name), destination)
    }),
  )
  await writeFile(join(paths.dist, 'AGENTS.md'), agentsInstructions, 'utf8')
  return { docs: [...docNames, ...references.map((page) => `${page.slug}.md`)], examples }
}

if (import.meta.main) {
  const packed = await packDocs({
    docs: join(packageDir, 'docs'),
    examples: join(packageDir, 'examples'),
    dist: join(packageDir, 'dist'),
    references: generateReferencePages,
  })
  process.stdout.write(
    `Packed ${packed.docs.length} docs and ${packed.examples.length} examples into dist.\n`,
  )
}
