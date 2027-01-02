import { POD_DISK_URGENT_FREE_BYTES } from '@dltech/atlas-core'

import { readPodDisk } from '../../metrics/cgroup'

export type DownloadSpace = { reserveBytes: number; freeBytes(): number | undefined }

const MEBIBYTE = 2 ** 20
const GIBIBYTE = 2 ** 30

const sizeOf = (bytes: number): string =>
  bytes < GIBIBYTE
    ? `${(Math.max(0, bytes) / MEBIBYTE).toFixed(1)} MB`
    : `${(bytes / GIBIBYTE).toFixed(1)} GB`

export const diskSpaceAt = (root: string): DownloadSpace => ({
  reserveBytes: POD_DISK_URGENT_FREE_BYTES,
  freeBytes: () => {
    const disk = readPodDisk({ root })
    return disk === null ? undefined : disk.diskLimitBytes - disk.diskUsedBytes
  },
})

export const refusalLine = (args: {
  name: string
  totalBytes: number
  freeBytes: number
  reserveBytes: number
}): string => {
  const size = args.totalBytes > 0 ? `it is ${sizeOf(args.totalBytes)}, ` : ''
  return `${args.name} was stopped and not saved: ${size}the sandbox disk has ${sizeOf(args.freeBytes)} free and Atlas keeps ${sizeOf(args.reserveBytes)} of that free.`
}
