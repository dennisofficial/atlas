import { STORAGE_SCRIPT_TAG } from './storage-script'

const HEAD_PATTERN = /<head(\s[^>]*)?>/i

const DOCTYPE = /^\s*<!doctype[^>]*>/i

const isHtml = (contentType: string | null): boolean =>
  (contentType ?? '').toLowerCase().startsWith('text/html')

export const injectedEtagOf = (etag: string): string =>
  etag.endsWith('"') ? `${etag.slice(0, -1)}-atlas"` : `${etag}-atlas`

export async function injectIntoHtml(html: string): Promise<string> {
  if (html.includes(STORAGE_SCRIPT_TAG)) return html
  if (HEAD_PATTERN.test(html)) {
    const rewriter = new HTMLRewriter().on('head', {
      element(element) {
        element.prepend(STORAGE_SCRIPT_TAG, { html: true })
      },
    })
    return rewriter.transform(new Response(html)).text()
  }
  const doctype = DOCTYPE.exec(html)
  if (doctype === null) return `${STORAGE_SCRIPT_TAG}${html}`
  return `${html.slice(0, doctype[0].length)}${STORAGE_SCRIPT_TAG}${html.slice(doctype[0].length)}`
}

export async function injectStorageScript({
  response,
  method,
}: {
  response: Response
  method: string
}): Promise<Response> {
  if (response.status !== 200 || !isHtml(response.headers.get('content-type'))) return response
  if (method === 'HEAD') return response
  const body = await injectIntoHtml(await response.text())
  const headers = new Headers(response.headers)
  const etag = headers.get('etag')
  if (etag !== null) headers.set('etag', injectedEtagOf(etag))
  return new Response(body, { status: response.status, statusText: response.statusText, headers })
}
