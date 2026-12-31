const FRAME_LIFETIME_MS = 60_000

const HAS_EXTENSION = /\.[a-z0-9]{1,8}$/i

const EXTENSION_OF_TYPE: Readonly<Record<string, string>> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/svg+xml': '.svg',
}

export const fileNameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1)

export const savedNameOf = (args: { name: string; mediaType: string }): string => {
  const name = fileNameOf(args.name).trim() || 'download'
  if (HAS_EXTENSION.test(name)) return name
  return `${name}${EXTENSION_OF_TYPE[args.mediaType] ?? ''}`
}

// Electron and Chrome treat a cross-origin `<a download>` as a navigation, and the Mac app sends
// that navigation to the default browser. An attachment that loads in a frame saves in place.
// https://developer.mozilla.org/en-US/docs/Web/HTML/Element/a#download
export function saveAttachmentUrl(url: string): void {
  const frame = document.createElement('iframe')
  frame.hidden = true
  frame.src = url
  document.body.append(frame)
  setTimeout(() => frame.remove(), FRAME_LIFETIME_MS)
}

export function saveBlob(args: { blob: Blob; name: string }): void {
  const url = URL.createObjectURL(args.blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = args.name
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), FRAME_LIFETIME_MS)
}

export async function saveFetched(args: { url: string; name: string }): Promise<void> {
  const response = await fetch(args.url)
  if (!response.ok) throw new Error(`Storage answered ${response.status}`)
  const blob = await response.blob()
  const mediaType = response.headers.get('content-type')?.split(';', 1)[0] ?? blob.type
  saveBlob({ blob, name: savedNameOf({ name: args.name, mediaType }) })
}
