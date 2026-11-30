import type { HostKnobs } from '../../src/agent/testing/fault-rig'

export enum EBenchPlugins {
  Prod = 'prod',
  None = 'none',
}

const EMPTY_MCP_SERVERS_FILE = 'bench-mcp-servers.json'

export const benchPluginsOf = (value: string): EBenchPlugins => {
  const found = Object.values(EBenchPlugins).find((plugins) => plugins === value)
  if (found === undefined) throw new Error(`unknown --plugins ${value}`)
  return found
}

export const pluginKnobsOf = (plugins: EBenchPlugins): HostKnobs =>
  plugins === EBenchPlugins.Prod
    ? { plugins: true, prodPorts: true, mcpServersFile: EMPTY_MCP_SERVERS_FILE }
    : {}
