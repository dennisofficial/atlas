const sections = /^`((?:[\w-]+\/)*[\w.-]+\.tsx?)`$|^(`{3,})(\w*)\n([\s\S]*?)^\2$/gm

export function tutorialFiles({ markdown, slug }: { markdown: string; slug: string }) {
  const files = new Map<string, string>()
  let path = `${slug}.ts`
  for (const [, filename, , language, block] of markdown.matchAll(sections)) {
    if (filename) {
      path = `${slug}/${filename}`
      continue
    }
    if (language !== 'ts' && language !== 'tsx') continue
    files.set(path, (files.get(path) ?? '') + block)
  }
  if (!files.size) throw new Error(`${slug} has no TypeScript blocks`)
  return files
}
