import { load } from 'cheerio'
import { z } from 'zod'
import { markdownUrl } from '../src/markdown-url'
import { docsOrigin, previewPath, previewSize } from '../src/social'

const targets = new Map<string, Set<string>>()
const links: string[] = []
const read = (path: string) => Bun.file(`out/${path}`).text()
const paths = load(await read('sitemap.xml'), { xml: true })('loc')
  .toArray()
  .map((node) => new URL(load(node).text()).pathname)
for (const path of paths) {
  const html = await read(path === '/' ? 'index.html' : `${path.slice(1)}.html`)
  const $ = load(html)
  if ($('h1').length !== 1) throw new Error(`Expected one title at ${path}`)
  const image = previewPath(path)
  const expectedImage = `${docsOrigin}${image}`
  if (
    new URL($('head meta[property="og:url"]').attr('content') ?? '').href !==
      `${docsOrigin}${path}` ||
    $('head meta[property="og:image"]').attr('content') !== expectedImage ||
    $('head meta[name="twitter:image"]').attr('content') !== expectedImage ||
    $('head meta[name="twitter:card"]').attr('content') !== 'summary_large_image'
  )
    throw new Error(`Incorrect social preview metadata at ${path}`)
  const bytes = await Bun.file(`out${image}`).bytes()
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
  if (
    header.getUint32(0) !== 0x89504e47 ||
    header.getUint32(16) !== previewSize.width ||
    header.getUint32(20) !== previewSize.height
  )
    throw new Error(`Expected a 1200 by 630 PNG at ${image}`)
  const anchors = new Set<string>()
  $('[id]').each((_, element) => {
    const id = $(element).attr('id')
    if (id) anchors.add(id)
  })
  targets.set(path, anchors)
  $('a[href]').each((_, element) => {
    const href = $(element).attr('href')
    if (!href) return
    const url = new URL(href, `https://docs.byatlas.io${path}`)
    if (url.host === 'docs.byatlas.io') links.push(url.pathname + url.hash)
  })
  if (path === '/') continue
  const root = path.split('/')[1]
  const expected = paths.filter((item) => item.split('/')[1] === root)
  const nav = $('nav[aria-label="Guide pages"]')
  const pages = nav
    .find('a[href^="/"]')
    .toArray()
    .map((link) => $(link).attr('href'))
  if (
    pages.join('\n') !== expected.join('\n') ||
    nav.find('[aria-current="page"]').attr('href') !== path
  )
    throw new Error(`Incomplete or out-of-order guide navigation at ${path}`)
  const md = await read(markdownUrl(path).slice(1))
  if (!md.startsWith('# ')) throw new Error(`No Markdown for ${path}`)
  if (path.startsWith('/sdk')) {
    const sdkFile = path === '/sdk' ? 'README' : path.split('/').at(-1)
    if (md !== (await Bun.file(`.sdk/docs/${sdkFile}.md`).text()))
      throw new Error(`SDK Markdown differs: ${path}`)
  }
}
const entries = z
  .array(z.object({ url: z.string(), title: z.string().min(1) }))
  .parse(JSON.parse(await read('search.json')))
const indexed = new Set(entries.map((item) => item.url))
if (indexed.size !== entries.length) throw new Error('Duplicate search results')
for (const path of paths)
  if (path !== '/' && !indexed.has(path)) throw new Error(`Not indexed: ${path}`)
const broken = new Set<string>()
for (const link of new Set([...links, ...indexed])) {
  const { pathname, hash } = new URL(link, 'https://docs.byatlas.io')
  if (pathname.endsWith('.md') && (await Bun.file(`out${pathname}`).exists())) continue
  const ids = targets.get(pathname)
  if (!ids || (hash && !ids.has(decodeURIComponent(hash.slice(1))))) broken.add(link)
}
if (broken.size) throw new Error(`Missing targets: ${[...broken].join(', ')}`)
if (![...new Bun.Glob('_next/static/media/potion-*.bin').scanSync('out')].length)
  throw new Error('Search model not bundled')
console.log(
  `Verified ${paths.length} pages, ${indexed.size} search targets and ${links.length} internal links`,
)
