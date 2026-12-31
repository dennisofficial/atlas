const EXTENSIONS = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/svg+xml': '.svg',
}

const HAS_EXTENSION = /\.[a-z0-9]{1,8}$/i
const UNSAFE = /[/\\:\u0000-\u001f]+/g
const GENERATED = /^([0-9a-f]{64}|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})(\.[a-z0-9]{1,8})?$/i

export function savedNameOf({ filename, title, mimeType }) {
  const titled = (title ?? '').split(/[/\\]/).at(-1).replace(UNSAFE, ' ').trim()
  const named = titled !== '' && (filename === '' || GENERATED.test(filename))
  const base = named ? titled : filename || 'download'
  return HAS_EXTENSION.test(base) ? base : `${base}${EXTENSIONS[mimeType] ?? ''}`
}

const claimed = new WeakSet()

export function saveMedia({ contents, url, title, onFailed = () => undefined }) {
  const { session } = contents
  const stop = () => {
    session.off('will-download', handleDownload)
    contents.off('destroyed', stop)
  }
  const handleDownload = (_event, item, source) => {
    if (source !== contents || item.getURL() !== url || claimed.has(item)) return
    claimed.add(item)
    stop()
    const defaultPath = savedNameOf({
      filename: item.getFilename(),
      title,
      mimeType: item.getMimeType(),
    })
    item.setSaveDialogOptions({ defaultPath })
    item.once('done', (_done, state) => {
      if (state === 'interrupted') onFailed()
    })
  }
  session.on('will-download', handleDownload)
  contents.once('destroyed', stop)
  contents.downloadURL(url)
}
