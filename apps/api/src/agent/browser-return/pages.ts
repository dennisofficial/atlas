const BODY_STYLE = 'margin:0;padding:2.5rem;font:16px/1.5 system-ui,sans-serif;color:#1c1c1c'

export const gonePageOf = (): string =>
  [
    '<!doctype html>',
    '<html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<title>Sign-in link expired</title></head>',
    `<body style="${BODY_STYLE}">`,
    '<p>This sign-in link expired or was already used. Ask Atlas to start the sign-in again.</p>',
    '</body></html>',
  ].join('')
