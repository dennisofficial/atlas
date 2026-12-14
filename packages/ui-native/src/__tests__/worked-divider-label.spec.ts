import { describe, expect, test } from 'bun:test'

import { filesLabelOf, workedDividerLabelOf } from '../worked-divider-label'

describe('workedDividerLabelOf', () => {
  test('names the label and the files changed', () => {
    expect(
      workedDividerLabelOf({
        label: 'Worked for 4m 12s',
        files: { count: 3, added: 12, removed: 4 },
      }),
    ).toBe('Worked for 4m 12s, 3 files changed')
  })

  test('uses the singular for one file', () => {
    expect(filesLabelOf(1)).toBe('1 file')
    expect(
      workedDividerLabelOf({
        label: 'Continued for 9s',
        files: { count: 1, added: 1, removed: 0 },
      }),
    ).toBe('Continued for 9s, 1 file changed')
  })

  test('leaves the files out when none changed', () => {
    expect(workedDividerLabelOf({ label: 'Worked for 9s', files: null })).toBe('Worked for 9s')
  })

  test('keeps a stopped label as it is', () => {
    expect(workedDividerLabelOf({ label: 'You stopped after 30s', files: null })).toBe(
      'You stopped after 30s',
    )
  })
})
