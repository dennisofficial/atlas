import { sandboxAliasPathOf } from '../files/sandbox-alias'

export enum ECaptureKind {
  Image = 'image',
  File = 'file',
}

export type SourceCapture = {
  kind: ECaptureKind
  destination: string
  path?: string | undefined
  url?: string | undefined
  fragment?: string | undefined
  ordinal: number
}

const SCHEME = /^([a-z][a-z0-9+.-]*):/i
const VARIABLE = /^(?:\$|\$\{)/
const REMOTE_SCHEMES: ReadonlySet<string> = new Set(['http', 'https', 'data'])

const decoded = (value: string): string => {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

const normalizedSegments = (value: string): string[] => {
  const segments: string[] = []
  for (const segment of value.split('/')) {
    if (segment === '' || segment === '.') continue
    if (segment === '..') {
      const last = segments.at(-1)
      if (last !== undefined && last !== '..') segments.pop()
      else segments.push(segment)
      continue
    }
    segments.push(segment)
  }
  return segments
}

const joinedPath = (base: string, relative: string): string =>
  `/${normalizedSegments(`${base}/${relative}`).join('/')}`

type Accepted = { kind: 'file'; bare: string } | { kind: 'remote'; url: string }

const acceptedOf = (args: { kind: ECaptureKind; destination: string }): Accepted | undefined => {
  const withoutAngle = args.destination.replace(/^</, '').replace(/>$/, '').trim()
  if (withoutAngle === '' || withoutAngle.startsWith('#') || withoutAngle.startsWith('//'))
    return undefined
  if (VARIABLE.test(withoutAngle)) return { kind: 'file', bare: withoutAngle }
  const alias = sandboxAliasPathOf(withoutAngle)
  if (alias !== undefined) return { kind: 'file', bare: alias }
  const scheme = SCHEME.exec(withoutAngle)?.[1]?.toLowerCase()
  if (scheme === undefined) return { kind: 'file', bare: withoutAngle }
  if (scheme === 'file') return { kind: 'file', bare: withoutAngle.replace(/^file:(?:\/\/)?/i, '') }
  if (args.kind === ECaptureKind.Image && REMOTE_SCHEMES.has(scheme))
    return { kind: 'remote', url: withoutAngle }
  return undefined
}

const pathOf = (args: { bare: string; baseDirectory?: string | undefined }): string | undefined => {
  const withoutFragment = args.bare.replace(/[?#].*$/, '')
  if (withoutFragment === '') return undefined
  if (withoutFragment.startsWith('//')) return undefined
  if (VARIABLE.test(withoutFragment)) return withoutFragment
  const decodedPath = decoded(withoutFragment)
  if (decodedPath.startsWith('/')) return `/${normalizedSegments(decodedPath).join('/')}`
  if (args.baseDirectory === undefined) return decodedPath
  return joinedPath(args.baseDirectory, decodedPath)
}

const fragmentOf = (destination: string): string | undefined => {
  const at = destination.indexOf('#')
  return at === -1 ? undefined : destination.slice(at + 1)
}

export const captureSourceOf = (args: {
  kind: ECaptureKind
  destination: string
  ordinal: number
  baseDirectory?: string | undefined
}): SourceCapture | undefined => {
  const accepted = acceptedOf({ kind: args.kind, destination: args.destination })
  if (accepted === undefined) return undefined
  const fragment = fragmentOf(args.destination)
  const fragmentPart = fragment === undefined ? {} : { fragment }
  if (accepted.kind === 'remote')
    return {
      kind: args.kind,
      destination: args.destination,
      url: accepted.url,
      ...fragmentPart,
      ordinal: args.ordinal,
    }
  const path = pathOf({
    bare: accepted.bare,
    ...(args.baseDirectory === undefined ? {} : { baseDirectory: args.baseDirectory }),
  })
  if (path === undefined) return undefined
  return {
    kind: args.kind,
    destination: args.destination,
    path,
    ...fragmentPart,
    ordinal: args.ordinal,
  }
}
