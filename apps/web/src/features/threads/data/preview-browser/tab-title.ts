import { NEW_TAB_URL } from './browser-model'
import { parseWebUrl } from './web-url'

const NEW_TAB_TITLE = 'New tab'

const decoded = (address: string): string => {
  try {
    return decodeURI(address)
  } catch {
    return address
  }
}

const bareAddressOf = (address: string): string =>
  decoded(address)
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/$/, '')

export function pageTitleOf(args: { url: string; title: string | undefined }): string | undefined {
  const title = args.title?.trim()
  if (!title || bareAddressOf(title) === bareAddressOf(args.url)) return undefined
  return title
}

export function titleOf(args: { url: string; title: string | undefined }): string {
  const { url } = args
  if (url === NEW_TAB_URL) return NEW_TAB_TITLE
  const title = pageTitleOf(args)
  if (title !== undefined) return title
  const parsed = parseWebUrl(url)
  if (parsed === null) return url
  return parsed.pathname === '/' ? parsed.host : parsed.pathname
}
