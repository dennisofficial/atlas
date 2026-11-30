const BRAND_TITLES: Readonly<Record<string, string>> = {
  linear: 'Linear',
  posthog: 'PostHog',
  github: 'GitHub',
  sentry: 'Sentry',
  notion: 'Notion',
  figma: 'Figma',
  stripe: 'Stripe',
  neon: 'Neon',
  vercel: 'Vercel',
  'wispr-flow': 'Wispr Flow',
  paper: 'Paper',
}

const MCP_SUFFIX = /[-_]mcp$/i

const capitalized = (word: string): string =>
  `${word.slice(0, 1).toUpperCase()}${word.slice(1).toLowerCase()}`

export const mcpServerTitleOf = (name: string): string => {
  const bare = name.trim().replace(MCP_SUFFIX, '')
  const brand = BRAND_TITLES[bare.toLowerCase()]
  if (brand !== undefined) return brand
  return bare
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map(capitalized)
    .join(' ')
}
