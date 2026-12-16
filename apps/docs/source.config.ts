import { defineConfig } from 'fumadocs-mdx/config'
import type { Root } from 'hast'
import { visit } from 'unist-util-visit'

function fenceTitles() {
  return (tree: Root) =>
    visit(tree, 'element', (node, _, parent) => {
      if (node.tagName !== 'code' || parent?.type !== 'element' || parent.tagName !== 'pre') return
      const meta = node.data && 'meta' in node.data ? node.data.meta : null
      const title = typeof meta === 'string' ? /title="([^"]+)"/.exec(meta)?.[1] : undefined
      if (title) parent.properties.title = title
    })
}

export default defineConfig({
  mdxOptions: {
    rehypeCodeOptions: false,
    remarkNpmOptions: false,
    remarkImageOptions: false,
    rehypePlugins: [fenceTitles],
  },
})
