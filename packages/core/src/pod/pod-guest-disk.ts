import { EPodDiskPressure, POD_DISK_GROW_FACTOR, podDiskPressureOf } from './pod-disk'

export const POD_GUEST_INODES_URGENT_AT = 0.9
export const POD_GUEST_INODES_URGENT_FREE = 50_000
export const POD_GUEST_DISK_CEILING_SHARE = 0.95
export const POD_GUEST_DISK_FULL_RECENT_MS = 120_000

const BYTES_PER_GB = 2 ** 30

const inodesFullOf = (args: { usedInodes: number; inodeLimit: number }): boolean => {
  if (args.inodeLimit <= 0) return false
  const usedInodes = Math.max(0, args.usedInodes)
  if (usedInodes / args.inodeLimit >= POD_GUEST_INODES_URGENT_AT) return true
  return args.inodeLimit - usedInodes < POD_GUEST_INODES_URGENT_FREE
}

export const podGuestDiskFullOf = (args: {
  usedBytes: number
  limitBytes: number
  usedInodes?: number | undefined
  inodeLimit?: number | undefined
  diskFullAt?: number | undefined
  now?: number | undefined
}): boolean => {
  if (args.diskFullAt !== undefined && args.now !== undefined) {
    if (args.now - args.diskFullAt <= POD_GUEST_DISK_FULL_RECENT_MS) return true
  }
  const bytes = podDiskPressureOf({ usedBytes: args.usedBytes, limitBytes: args.limitBytes })
  if (bytes === EPodDiskPressure.Urgent) return true
  if (args.usedInodes === undefined || args.inodeLimit === undefined) return false
  return inodesFullOf({ usedInodes: args.usedInodes, inodeLimit: args.inodeLimit })
}

export const podGuestDiskGrowthOf = (args: {
  limitBytes: number
  maxGb: number
}): number | undefined => {
  if (args.limitBytes <= 0) return undefined
  if (args.limitBytes >= args.maxGb * BYTES_PER_GB * POD_GUEST_DISK_CEILING_SHARE) return undefined
  const limitGb = Math.round(args.limitBytes / BYTES_PER_GB)
  return Math.min(args.maxGb, Math.ceil(limitGb * POD_DISK_GROW_FACTOR))
}
