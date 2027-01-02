const IPV4 = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/
const IPV4_IN_IPV6 = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/
const PRIVATE_IPV6 = /^(f[cd][0-9a-f]{2}|fe[89ab][0-9a-f]):/

const isPrivateIpv4 = ([first, second]: readonly [number, number]): boolean =>
  first === 0 ||
  first === 10 ||
  first === 127 ||
  (first === 169 && second === 254) ||
  (first === 172 && second >= 16 && second <= 31) ||
  (first === 192 && second === 168)

const isPrivateIpv6 = (address: string): boolean => {
  if (address === '::1' || address === '::') return true
  const mapped = IPV4_IN_IPV6.exec(address)
  if (mapped?.[1] === undefined) return PRIVATE_IPV6.test(address)
  const high = Number.parseInt(mapped[1], 16)
  return isPrivateIpv4([high >> 8, high & 0xff])
}

const hostOf = (url: string): string | undefined => {
  try {
    return new URL(url).hostname.replace(/\.$/, '')
  } catch {
    return undefined
  }
}

export const isPrivateAddress = (url: string): boolean => {
  const host = hostOf(url)
  if (host === undefined) return false
  if (host.startsWith('[')) return isPrivateIpv6(host.slice(1, -1))
  if (host === 'localhost' || host.endsWith('.localhost')) return true
  const octets = IPV4.exec(host)
  return octets !== null && isPrivateIpv4([Number(octets[1]), Number(octets[2])])
}
