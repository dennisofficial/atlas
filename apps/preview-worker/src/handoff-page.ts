const escapeHtml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')

const scriptString = (value: string): string => JSON.stringify(value).replaceAll('<', '\\u003c')

export function handoffPage(link: string): string {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Return to Atlas</title>
<style>body{font:16px system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;margin:0;color:#222;text-align:center}h1{font-size:20px;font-weight:600;margin:0 0 6px}p{margin:0;color:#666}a{display:inline-block;margin-top:16px;color:#222;font-size:15px;font-weight:500}</style>
</head>
<body>
<main>
<h1>Return to Atlas</h1>
<p>Choose Open Atlas in your browser to finish signing in. You can close this tab afterward.</p>
<a href="${escapeHtml(link)}">Open Atlas</a>
</main>
<script>window.location.href = ${scriptString(link)}</script>
</body>
</html>`
}
