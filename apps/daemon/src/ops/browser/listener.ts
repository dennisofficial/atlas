import { readdir, readFile, readlink } from 'node:fs/promises'

export enum EListener {
  None = 'none',
  Own = 'own',
  Stranger = 'stranger',
}

const LISTEN = '0A'
const REACHES_IPV4_LOOPBACK = [
  '0100007F',
  '00000000',
  '00000000000000000000000000000000',
  '0000000000000000FFFF00000100007F',
]

const listeningInodes = async (port: number): Promise<string[]> => {
  const suffix = port.toString(16).toUpperCase().padStart(4, '0')
  const tables = await Promise.all(
    ['/proc/net/tcp', '/proc/net/tcp6'].map((path) => readFile(path, 'utf8').catch(() => '')),
  )
  return tables.flatMap((table) =>
    table.split('\n').flatMap((line) => {
      const [, local, , state, , , , , , inode] = line.trim().split(/\s+/u)
      const [address, hexPort] = local?.split(':') ?? []
      const matches =
        state === LISTEN && hexPort === suffix && REACHES_IPV4_LOOPBACK.includes(address ?? '')
      return matches && inode !== undefined ? [inode] : []
    }),
  )
}

const socketsOf = async (pid: number): Promise<Set<string>> => {
  const descriptors = await readdir(`/proc/${pid}/fd`).catch(() => [])
  const targets = await Promise.all(
    descriptors.map((fd) => readlink(`/proc/${pid}/fd/${fd}`).catch(() => '')),
  )
  return new Set(targets.flatMap((target) => /^socket:\[(\d+)\]$/u.exec(target)?.[1] ?? []))
}

export const listenerOf = async (args: { port: number; pid: number }): Promise<EListener> => {
  const inodes = await listeningInodes(args.port)
  if (inodes.length === 0) return EListener.None
  const own = await socketsOf(args.pid)
  return inodes.every((inode) => own.has(inode)) ? EListener.Own : EListener.Stranger
}
