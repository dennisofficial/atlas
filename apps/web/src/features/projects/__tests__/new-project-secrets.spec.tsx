import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { emptyProjectDraft } from '@dltech/atlas-client/settings'

import { SecretsEditor } from '../new-project-secrets-editor'

describe('creation secrets', () => {
  it('offers named, masked, removable values and inline validation without nested dialogs', () => {
    const html = renderToStaticMarkup(
      <SecretsEditor
        draft={{ ...emptyProjectDraft(), secrets: [{ name: 'TOKEN', value: 'private' }] }}
        patch={() => undefined}
      />,
    )
    expect(html).toContain('type="text"')
    expect(html).not.toContain('type="password"')
    expect(html).toContain('-webkit-text-security:disc')
    expect(html).toContain('autoComplete="off"')
    expect(html).toContain('autoCapitalize="none"')
    expect(html).toContain('autoCorrect="off"')
    expect(html).toContain('spellCheck="false"')
    expect(html).toContain('data-1p-ignore="true"')
    expect(html).toContain('data-lpignore="true"')
    expect(html).toContain('Reveal value 1')
    expect(html).toContain('aria-pressed="false"')
    expect(html).toContain('value="TOKEN"')
    expect(html).toContain('Remove TOKEN')
    expect(html).toContain('Paste .env')
    expect(html).not.toContain('role="dialog"')
    const invalid = renderToStaticMarkup(
      <SecretsEditor
        draft={{ ...emptyProjectDraft(), secrets: [{ name: 'TOKEN', value: '' }] }}
        patch={() => undefined}
      />,
    )
    expect(invalid).toContain('Enter a value for TOKEN')
    expect(invalid).toContain('role="alert"')
  })
})
