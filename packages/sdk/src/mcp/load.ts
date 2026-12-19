export const loadMcp = async () => {
  const [mcp, stdio] = await Promise.all([import('@ai-sdk/mcp'), import('@ai-sdk/mcp/mcp-stdio')])
  return {
    createMCPClient: mcp.createMCPClient,
    StdioMCPTransport: stdio.StdioMCPTransport,
  }
}

export type McpSdk = Awaited<ReturnType<typeof loadMcp>>
