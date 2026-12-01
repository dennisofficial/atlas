const escapeHtml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')

const retryHrefOf = (url: string): string => {
  if (!URL.canParse(url)) return '/'
  return escapeHtml(new URL(url).href)
}

const pageOf = (retryHref: string): string => `<!doctype html>
<html lang="en" data-atlas-preview-starting>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Preview unavailable</title>
<style>:root{color-scheme:dark}body{margin:0;box-sizing:border-box;min-height:100vh;display:grid;place-items:center;padding:24px;background:#252525;color:#eaeaea;font:15px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif}main{width:100%;max-width:34rem}.icon{display:block;color:#8f8f8f}h1{margin:12px 0 8px;font-size:18px;font-weight:600;line-height:1.3}p{margin:0 0 6px;color:#b4b4b4}a{display:inline-flex;align-items:center;justify-content:center;min-height:36px;margin-top:20px;padding:0 18px;border-radius:8px;background:#eaeaea;color:#252525;font-weight:600;text-decoration:none}a:hover{background:#fff}a:focus-visible{outline:2px solid #eaeaea;outline-offset:3px}</style>
</head>
<body>
<main>
<svg class="icon" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7.5V13"/><path d="M12 16.5h.01"/></svg>
<h1>Preview unavailable</h1>
<p>Atlas cannot reach the preview server for this page. The session can still be running.</p>
<p>Start or restart the preview service, then retry.</p>
<a href="${retryHref}">Retry</a>
</main>
</body>
</html>`

export function previewUnavailablePage(args: { url: string }): Response {
  return new Response(pageOf(retryHrefOf(args.url)), {
    status: 503,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}
