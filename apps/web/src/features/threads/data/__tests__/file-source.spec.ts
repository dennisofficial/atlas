import { describe, expect, it } from 'bun:test'
import { POD_PARKED_MESSAGE } from '@dltech/atlas-protocol'
import { CloudApiError } from '@/lib/cloud-api'

import { isPodParked } from '../file-source'

describe('isPodParked', () => {
  it('recognises the parked failure', () => {
    expect(isPodParked(new CloudApiError({ message: POD_PARKED_MESSAGE, status: 412 }))).toBe(true)
  })

  it('leaves other failures alone', () => {
    expect(isPodParked(new CloudApiError({ message: 'nope', status: 500 }))).toBe(false)
    expect(isPodParked(new Error(POD_PARKED_MESSAGE))).toBe(false)
  })
})
