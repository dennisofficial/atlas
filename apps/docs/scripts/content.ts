import { parse, stringify } from 'yaml'
import { z } from 'zod'

const frontmatter = z.object({
  title: z.string().min(1),
  description: z.string().min(1),
  task: z.string().trim().min(1),
  keywords: z.array(z.string()).default([]),
})

export function cloudGuide(source: string) {
  const expanded = source.replaceAll('\r\n', '\n')
  const match = /^---\n([\s\S]+?)\n---\n/.exec(expanded)
  if (!match?.[1]) throw new Error('Expected page frontmatter')
  const metadata = frontmatter.parse(parse(match[1]))
  const body = expanded.slice(match[0].length).trim()
  const markdown = body
    .split(/^(```[^\n]*\n[\s\S]*?^```$)/gm)
    .map((part, i) => {
      if (i % 2) return part
      return part
        .replaceAll(/^<\/?Steps>$/gm, '')
        .replaceAll(
          /^<Callout type="(\w+)">\n([\s\S]*?)\n<\/Callout>$/gm,
          (_, type: string, text: string) =>
            `> **${type.toUpperCase()}**: ${text.replaceAll('\n', '\n> ')}`,
        )
        .replaceAll('](/', '](https://docs.byatlas.io/')
    })
    .join('')
  return { ...metadata, expanded, markdown: `# ${metadata.title}\n\n${markdown}\n` }
}

export function sdkGuide({ markdown, labels }: { markdown: string; labels: readonly string[] }) {
  const page = markdown.replaceAll('\r\n', '\n').trim()
  const heading = /^# (.+)\n+/.exec(page)
  if (!heading?.[1]) throw new Error('Expected a Markdown title')
  const title = heading[1]
  const [description = title, task, ...keywords] = labels
  const body = page
    .slice(heading[0].length)
    .split(/^(```[^\n]*\n[\s\S]*?^```$)/gm)
    .map((part, i) => {
      if (i % 2) {
        const install = /^```sh\nnpm (?:i|install) ([\w@/ .-]+)\n```$/.exec(part)
        return install?.[1]
          ? `<PackageInstall packages={${JSON.stringify(install[1].split(' '))}} />`
          : part
      }
      return part
        .replaceAll(/\]\(\.\/([\w-]+)\.md(?=[)#])/g, (_, slug: string) =>
          slug === 'README' ? '](/sdk' : `](/sdk/${slug}`,
        )
        .replaceAll(
          '](../examples/',
          '](https://github.com/dennisofficial/atlas/tree/main/packages/sdk/examples/',
        )
        .replaceAll('](https://docs.byatlas.io/sdk', '](/sdk')
    })
    .join('')
  const expanded = `---\n${stringify({ title, description, task, keywords })}---\n\n${body}\n`
  return { title, description, expanded, markdown }
}

export function validateOrder({ pages, files }: { pages: string[]; files: string[] }) {
  if (
    pages[0] !== 'index' ||
    new Set(pages).size !== pages.length ||
    [...pages].sort().join('/') !== [...files].sort().join('/')
  )
    throw new Error('List every page once in the navigation with index first')
}
