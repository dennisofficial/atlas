export type McpIconUrls = { light?: string | undefined; dark?: string | undefined }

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
