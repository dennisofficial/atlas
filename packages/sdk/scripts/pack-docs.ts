import { existsSync } from 'node:fs'
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { generateReference } from './reference'

const here = dirname(fileURLToPath(import.meta.url))
const packageDir = join(here, '..')

const exampleLink = /\.\.\/examples\/((?:[\w-]+\/)*[\w.-]+\.(?:ts|json|txt))(?=[)#])/g

export const agentsInstructions = `# @byatlas/agent-sdk

The guides in \`docs/\` and \`docs/reference.md\` document the version of this package installed here.

- Read \`docs/README.md\` for the guides index and \`docs/reference.md\` for every export, its signature and its options.
- Prefer these installed files over the website or the source repository when the installed version is what you code against.
- Choose a cookbook from \`docs/README.md#cookbooks\`. Read the steps in order. Each cookbook builds one file from its TypeScript blocks.
- For a runnable starting point, follow “See a working example” at the end. Copy the linked file from \`examples/\`, or the full directory for a multi-file example with fixtures.
`

export const referencedExamples = (docs: readonly string[]): readonly string[] =>
  [
    ...new Set(
      docs.flatMap((body) =>
        [...body.matchAll(exampleLink)].flatMap((match) => (match[1] ? [match[1]] : [])),
      ),
    ),
  ].sort()

export const packDocs = async (paths: {
  docs: string
  examples: string
  dist: string
  reference: () => string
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
  await writeFile(
    join(distDocs, 'reference.md'),
    `# SDK reference\n\n${paths.reference()}\n`,
    'utf8',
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
  return { docs: [...docNames, 'reference.md'], examples }
}

if (import.meta.main) {
  const packed = await packDocs({
    docs: join(packageDir, 'docs'),
    examples: join(packageDir, 'examples'),
    dist: join(packageDir, 'dist'),
    reference: generateReference,
  })
  process.stdout.write(
    `Packed ${packed.docs.length} docs and ${packed.examples.length} examples into dist.\n`,
  )
}
