const escapeRegExp = (value: string): string => value.replace(/[.+^${}()|[\]\\]/g, '\\$&')

/** Turn a glob (`**`, `*`, `?`) into an anchored regular expression over a `/`-separated path. */
export const globToRegExp = (glob: string): RegExp => {
  let pattern = ''
  for (let index = 0; index < glob.length; index += 1) {
    const char = glob[index]
    if (char === '*') {
      if (glob[index + 1] === '*') {
        pattern += '.*'
        index += 1
        if (glob[index + 1] === '/') index += 1
      } else {
        pattern += '[^/]*'
      }
    } else if (char === '?') {
      pattern += '[^/]'
    } else {
      pattern += escapeRegExp(char ?? '')
    }
  }
  return new RegExp(`^${pattern}$`)
}

export const matchesGlob = ({ glob, path }: { glob: string; path: string }): boolean =>
  globToRegExp(glob).test(path)
