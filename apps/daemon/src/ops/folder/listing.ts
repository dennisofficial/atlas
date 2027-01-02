const ENTITIES: Readonly<Record<string, string>> = {
  '&quot;': '"',
  '&apos;': "'",
  '&#39;': "'",
  '&lt;': '<',
  '&gt;': '>',
  '&amp;': '&',
}

const unescaped = (text: string): string =>
  text.replaceAll(/&(?:quot|apos|#39|lt|gt|amp);/g, (entity) => ENTITIES[entity] ?? entity)

export const bareEtag = (etag: string): string => unescaped(etag).replaceAll('"', '')

export const decodedKey = (key: string): string =>
  decodeURIComponent(unescaped(key).replaceAll('+', ' '))

export const tagOf = (args: { xml: string; tag: string }): string | undefined =>
  new RegExp(`<${args.tag}>([^<]*)</${args.tag}>`).exec(args.xml)?.[1]

export const blocksOf = (args: { xml: string; tag: string }): readonly string[] =>
  [...args.xml.matchAll(new RegExp(`<${args.tag}>(.*?)</${args.tag}>`, 'gs'))].map(
    (match) => match[1] ?? '',
  )
