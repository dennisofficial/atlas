import { describe, expect, it } from 'bun:test'

import {
  POD_GUEST_DISK_FULL_RECENT_MS,
  podGuestDiskFullOf,
  podGuestDiskGrowthOf,
} from '../pod-guest-disk'

const GIB = 2 ** 30

describe('podGuestDiskFullOf', () => {
  it('is full when the bytes are urgent', () => {
    expect(podGuestDiskFullOf({ usedBytes: 37 * GIB, limitBytes: 40 * GIB })).toBe(true)
  })

  it('is not full at 74% of the bytes alone', () => {
    expect(podGuestDiskFullOf({ usedBytes: 29.6 * GIB, limitBytes: 40 * GIB })).toBe(false)
  })

  it('is full when the inodes ran out at 74% of the bytes (the incident)', () => {
    expect(
      podGuestDiskFullOf({
        usedBytes: 29.6 * GIB,
        limitBytes: 40 * GIB,
        usedInodes: 2_600_000,
        inodeLimit: 2_621_440,
      }),
    ).toBe(true)
  })

  it('is full at 90% of the inodes', () => {
    expect(
      podGuestDiskFullOf({
        usedBytes: GIB,
        limitBytes: 40 * GIB,
        usedInodes: 2_359_296,
        inodeLimit: 2_621_440,
      }),
    ).toBe(true)
  })

  it('is full when fewer than 50,000 inodes are free on a large filesystem', () => {
    expect(
      podGuestDiskFullOf({
        usedBytes: GIB,
        limitBytes: 40 * GIB,
        usedInodes: 6_520_000,
        inodeLimit: 6_553_600,
      }),
    ).toBe(true)
  })

  it('is not full with inodes to spare', () => {
    expect(
      podGuestDiskFullOf({
        usedBytes: GIB,
        limitBytes: 40 * GIB,
        usedInodes: 2_410_055,
        inodeLimit: 6_553_600,
      }),
    ).toBe(false)
  })

  it('ignores inode figures that are missing or empty', () => {
    expect(podGuestDiskFullOf({ usedBytes: GIB, limitBytes: 40 * GIB, usedInodes: 5 })).toBe(false)
    expect(
      podGuestDiskFullOf({ usedBytes: GIB, limitBytes: 40 * GIB, usedInodes: 0, inodeLimit: 0 }),
    ).toBe(false)
  })

  it('is full at 50% of the bytes when the disk reported ENOSPC a moment ago', () => {
    expect(
      podGuestDiskFullOf({
        usedBytes: 20 * GIB,
        limitBytes: 40 * GIB,
        diskFullAt: 1_000_000,
        now: 1_000_000 + POD_GUEST_DISK_FULL_RECENT_MS,
      }),
    ).toBe(true)
  })

  it('is not full on an ENOSPC mark that went stale', () => {
    expect(
      podGuestDiskFullOf({
        usedBytes: 20 * GIB,
        limitBytes: 40 * GIB,
        diskFullAt: 1_000_000,
        now: 1_000_000 + POD_GUEST_DISK_FULL_RECENT_MS + 1,
      }),
    ).toBe(false)
  })

  it('is not full on an ENOSPC mark without a clock reading', () => {
    expect(
      podGuestDiskFullOf({ usedBytes: 20 * GIB, limitBytes: 40 * GIB, diskFullAt: 1_000_000 }),
    ).toBe(false)
  })

  it('is not full when the limit is unknown', () => {
    expect(podGuestDiskFullOf({ usedBytes: 0, limitBytes: 0 })).toBe(false)
  })
})

describe('podGuestDiskGrowthOf', () => {
  it('doubles the disk', () => {
    expect(podGuestDiskGrowthOf({ limitBytes: 40 * GIB, maxGb: 100 })).toBe(80)
  })

  it('rounds the filesystem size to whole gigabytes first', () => {
    expect(podGuestDiskGrowthOf({ limitBytes: 19.6 * GIB, maxGb: 100 })).toBe(40)
  })

  it('caps the growth at the ceiling', () => {
    expect(podGuestDiskGrowthOf({ limitBytes: 60 * GIB, maxGb: 100 })).toBe(100)
  })

  it('has no growth at the ceiling or without a limit', () => {
    expect(podGuestDiskGrowthOf({ limitBytes: 100 * GIB, maxGb: 100 })).toBeUndefined()
    expect(podGuestDiskGrowthOf({ limitBytes: 0, maxGb: 100 })).toBeUndefined()
  })

  it('treats the filesystem of a ceiling-size disk as at the ceiling', () => {
    expect(podGuestDiskGrowthOf({ limitBytes: 97.5 * GIB, maxGb: 100 })).toBeUndefined()
    expect(podGuestDiskGrowthOf({ limitBytes: 90 * GIB, maxGb: 100 })).toBe(100)
  })
})
