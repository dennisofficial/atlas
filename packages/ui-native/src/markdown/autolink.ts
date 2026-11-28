export interface IAutolink {
  href: string
  label: string
  next: number
}

interface IAutolinkArgs {
  text: string
  index: number
}

const ANGLE_URL = /<([A-Za-z][A-Za-z0-9+.-]{1,31}:[^\s<>]*)>/y
const ANGLE_EMAIL =
  /<([A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*)>/y
const BARE_URL = /(?:https?:\/\/|www\.)[\p{L}\p{N}][^\s<]*/iuy
const BARE_EMAIL = /[A-Za-z0-9._+-]+@[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+/y
const URL_BOUNDARY = /[\s*_~(]/
const EMAIL_CHAR = /[A-Za-z0-9._+-]/
const TRAILING_PUNCTUATION = /[?!.,:;*_~'"]/

const matchAt = ({ pattern, text, index }: { pattern: RegExp; text: string; index: number }) => {
  pattern.lastIndex = index
  return pattern.exec(text)
}

const countOf = ({ text, char }: { text: string; char: string }) => text.split(char).length - 1

const trimTrailing = (raw: string) => {
  let end = raw.length
  while (end > 0) {
    const char = raw.charAt(end - 1)
    const body = raw.slice(0, end)
    const unbalancedParen =
      char === ')' && countOf({ text: body, char: ')' }) > countOf({ text: body, char: '(' })
    if (!TRAILING_PUNCTUATION.test(char) && !unbalancedParen) break
    end--
  }
  return raw.slice(0, end)
}

const startsUrl = ({ text, index }: IAutolinkArgs) => {
  if (index === 0) return true
  const previous = text.charAt(index - 1)
  if (previous === '(' && text.charAt(index - 2) === ']') return false
  return URL_BOUNDARY.test(previous)
}

const tryAngle = ({ text, index }: IAutolinkArgs): IAutolink | null => {
  if (text.charAt(index) !== '<') return null
  const url = matchAt({ pattern: ANGLE_URL, text, index })
  if (url?.[1] !== undefined) {
    return { href: url[1], label: url[1], next: index + url[0].length }
  }
  const email = matchAt({ pattern: ANGLE_EMAIL, text, index })
  if (email?.[1] === undefined) return null
  return { href: `mailto:${email[1]}`, label: email[1], next: index + email[0].length }
}

const tryBareUrl = ({ text, index }: IAutolinkArgs): IAutolink | null => {
  if (!startsUrl({ text, index })) return null
  const match = matchAt({ pattern: BARE_URL, text, index })
  if (!match) return null
  const label = trimTrailing(match[0])
  const href = /^www\./i.test(label) ? `http://${label}` : label
  return { href, label, next: index + label.length }
}

const tryBareEmail = ({ text, index }: IAutolinkArgs): IAutolink | null => {
  if (index > 0 && EMAIL_CHAR.test(text.charAt(index - 1))) return null
  const match = matchAt({ pattern: BARE_EMAIL, text, index })
  if (!match) return null
  const label = match[0]
  if (/[-_]$/.test(label)) return null
  return { href: `mailto:${label}`, label, next: index + label.length }
}

export const readAutolink = (args: IAutolinkArgs): IAutolink | null =>
  tryAngle(args) ?? tryBareUrl(args) ?? tryBareEmail(args)
