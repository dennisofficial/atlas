import { describe, expect, it } from 'bun:test'

import {
  ESettingFieldKind,
  fieldValuesFrom,
  type IFieldValues,
  type ISettingField,
} from '../setting-fields'
import { diffChanges } from '../setting-values'

const FIELDS: ISettingField[] = [
  { key: 'a.toggle', title: 'A', description: '', kind: ESettingFieldKind.Toggle, fallback: false },
  { key: 'b.text', title: 'B', description: '', kind: ESettingFieldKind.Text, fallback: 'x' },
  {
    key: 'c.range',
    title: 'C',
    description: '',
    kind: ESettingFieldKind.Range,
    fallback: 3,
    min: 0,
    max: 10,
    step: 1,
    unit: '',
  },
]

describe('setting fields', () => {
  it('reads stored values and falls back on a missing or mistyped one', () => {
    const values = new Map<string, string | number | boolean>([
      ['a.toggle', true],
      ['b.text', 7],
    ])
    expect(fieldValuesFrom({ fields: FIELDS, values })).toEqual({
      'a.toggle': true,
      'b.text': 'x',
      'c.range': 3,
    })
  })

  it('diffs a field draft into only the keys that changed', () => {
    const saved = fieldValuesFrom({ fields: FIELDS, values: new Map() })
    const draft: IFieldValues = { ...saved, 'a.toggle': true, 'c.range': 5 }
    expect(diffChanges({ saved, draft })).toEqual({ 'a.toggle': true, 'c.range': 5 })
    expect(diffChanges({ saved, draft: saved })).toEqual({})
  })
})
