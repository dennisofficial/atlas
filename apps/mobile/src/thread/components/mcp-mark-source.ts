export type McpIconUrls = {
  light?: string | undefined
  dark?: string | undefined
  lightEdge?: boolean | undefined
  darkEdge?: boolean | undefined
}

export const mcpMarkSourceOf = ({
  icon,
  dark,
  failed,
}: {
  icon: McpIconUrls | undefined
  dark: boolean
  failed: string | undefined
}): string | null => {
  const source = dark ? (icon?.dark ?? icon?.light) : (icon?.light ?? icon?.dark)
  if (source === undefined || source === failed) return null
  return source
}

export const mcpMarkEdgeOf = ({
  icon,
  dark,
}: {
  icon: McpIconUrls | undefined
  dark: boolean
}): boolean => (dark ? icon?.darkEdge : icon?.lightEdge) === true
