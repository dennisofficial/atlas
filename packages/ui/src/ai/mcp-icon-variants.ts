export type McpIconUrls = {
  light?: string | undefined
  dark?: string | undefined
  lightEdge?: boolean | undefined
  darkEdge?: boolean | undefined
}

export type McpIconVariants = { light: string; dark: string }

export const mcpIconVariantsOf = (icon: McpIconUrls | undefined): McpIconVariants | null => {
  const light = icon?.light ?? icon?.dark
  const dark = icon?.dark ?? icon?.light
  if (light === undefined || dark === undefined) return null
  return { light, dark }
}
