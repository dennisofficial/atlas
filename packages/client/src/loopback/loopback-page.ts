import { EReturnResult, type ReturnOutcome } from '@dltech/atlas-core'

export type LoopbackCopy = {
  connected: string
  failed: (reason?: string | undefined) => string
}

const escapeHtml = (text: string): string =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')

const PAGE_STYLE = [
  ':root{color-scheme:light dark;--bg:#f2f2f2;--text:#262626;--muted:#646464}',
  '@media (prefers-color-scheme:dark){:root{--bg:#252525;--text:#eaeaea;--muted:#828282}}',
  '*{box-sizing:border-box}',
  'html,body{height:100%;margin:0}',
  'body{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1.5rem;padding:2rem;text-align:center;background:var(--bg);color:var(--text);font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}',
  'svg{width:80px;height:80px;flex:none}',
  'main{display:flex;flex-direction:column;gap:.75rem;max-width:26rem}',
  'h1{margin:0;font-size:1.125rem;font-weight:500;line-height:1.4;text-wrap:balance}',
  'p{margin:0;font-size:.9375rem;line-height:1.5;color:var(--muted)}',
].join('')

const ATLAS_MARK =
  '<svg viewBox="0 0 512 512" role="img" aria-label="Atlas"><path fill="currentColor" d="M88 372 245 132q10-14 20 0l66 104-48 31-28-43-103 156q-4 5-12 5H96q-14 0-8-13Z"/><path fill="currentColor" d="M345 247 415 366q7 19-10 19h-43q-8 0-12-7l-60-98Z"/></svg>'

const copyTextOf = (args: { copy: LoopbackCopy; outcome: ReturnOutcome }): string =>
  args.outcome.result === EReturnResult.Failed
    ? args.copy.failed(args.outcome.reason)
    : args.copy.connected

export const loopbackPageOf = (args: { copy: LoopbackCopy; outcome: ReturnOutcome }): string => {
  const text = escapeHtml(copyTextOf(args))

  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<title>Atlas</title>',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<meta name="color-scheme" content="light dark">',
    `<style>${PAGE_STYLE}</style>`,
    '</head>',
    '<body>',
    ATLAS_MARK,
    '<main>',
    `<h1>${text}</h1>`,
    '<p>You can close this tab.</p>',
    '</main>',
    '</body>',
    '</html>',
  ].join('')
}
