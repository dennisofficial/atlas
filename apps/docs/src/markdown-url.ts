export function markdownUrl(url: string) {
  return url === '/sdk' ? '/sdk/README.md' : `${url}.md`
}
