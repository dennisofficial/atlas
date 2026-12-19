import type { ReferenceGroupProse } from './reference-prose-types'

const slots = {
  name: 'The plugin name.',
  pod: 'The tools, hooks and prompts that run in your process.',
  events: 'The plugin’s event schemas.',
  views: 'Control-plane views, unused by the SDK.',
  hostViews: 'Host views, unused by the SDK.',
  commands: 'Commands, unused by the SDK.',
  control: 'Control-plane hooks, unused by the SDK.',
  client: 'Client hooks, unused by the SDK.',
  transport: 'The plugin does not use a daemon.',
}

export const codingPlugins: ReferenceGroupProse = {
  title: 'Coding and subscription plugins',
  intro:
    'Import these from `@byatlas/agent-sdk`. Pass only the plugins you want in `createAgent({ model, plugins })`. No Atlas service is required.',
  entries: [
    {
      name: 'codingAgentPlugin',
      summary:
        'Adds Atlas coding guidance for the tools active on each step. It grants no tools or permissions.',
    },
    {
      name: 'instructionsPlugin',
      summary:
        'Loads repository instructions at turn start and nested instructions after a tool touches their directory.',
      members: { options: 'Choose a root and a file reader.' },
    },
    {
      name: 'InstructionsPluginOptions',
      summary: 'Where to look for `AGENTS.md`.',
      members: {
        root: 'Root directory, relative to cwd or absolute. Defaults to the nearest Git root, otherwise cwd.',
        files: 'Read from this adapter instead of the local filesystem.',
        sandbox: 'Read instructions through this sandbox instead of the host filesystem.',
      },
    },
    {
      name: 'skillsPlugin',
      summary:
        'Lists model-invocable skills and adds `skill` to load the instructions or a file bundled with a skill.',
      members: { options: 'Choose directories and a file reader.' },
    },
    {
      name: 'SkillsPluginOptions',
      summary: 'Where to look for skills.',
      members: {
        directories: 'Replaces the default `.agents/skills`. Relative directories start at cwd.',
        files: 'Read from this adapter instead of the local filesystem.',
        sandbox: 'Read skills through this sandbox instead of the host filesystem.',
      },
    },
    {
      name: 'WorkspaceEntry',
      summary: 'Metadata returned by a workspace file adapter.',
      members: {
        kind: 'Either `file` or `directory`.',
        size: 'File size in bytes. Use zero for directories.',
      },
    },
    {
      name: 'WorkspaceFiles',
      summary:
        'A read-only adapter for instructions and skills. It receives absolute paths. Enforce your workspace boundary in every operation.',
      members: {
        stat: 'Return kind (`file` or `directory`) and size in bytes, or undefined for missing paths, links and other entries.',
        list: 'Return direct child names, not full paths.',
        readText: 'Read one regular file as text without following links.',
      },
    },
    {
      name: 'subAgentsPlugin',
      summary:
        'Adds `agent_spawn`. Each call starts a new child thread in the background and returns a receipt; the child’s answer or failure arrives as a notice that starts or joins a turn.',
      members: {
        options: 'Explicit child capabilities. Nothing is inherited from the parent’s tool set.',
        close: 'Interrupt every running child and deliver no further endings.',
      },
    },
    {
      name: 'SubAgentsPlugin',
      summary:
        'A plugin that runs every child in this process. It does not restore a running child after a restart.',
      members: { ...slots, close: 'Interrupt every running child and deliver no further endings.' },
    },
    {
      name: 'SubAgentsPluginOptions',
      summary:
        'Child execution settings. A child that pauses for approval does not execute the gated tool.',
      members: {
        model: 'The child’s model source.',
        tools: 'The only tools granted to the child. None by default.',
        toolApproval: 'Child-only tool approval policy. The parent gates the spawn separately.',
        systemPrompt: 'Instructions for the child, independent of the parent.',
        maxSteps: 'Maximum model steps per child.',
        timeoutMs: 'Time in milliseconds before the child is interrupted.',
      },
    },
    {
      name: 'mcpPlugin',
      summary:
        'Connects to your MCP servers, lists their tools and returns a plugin. Close it when finished.',
      members: { options: 'The servers, clients, tool sets and request timeouts.' },
    },
    {
      name: 'McpPluginOptions',
      summary: 'Controls MCP sources, startup and tool execution.',
      members: {
        servers: 'The servers to connect to and the credentials to send.',
        clients:
          'MCP clients you created with `createMCPClient`, keyed by the name to add their tools under. The plugin closes them.',
        tools:
          'Tool sets from `client.tools()`, keyed by the name to add them under. The plugin does not own their client.',
        callTimeoutMs: 'Timeout per tool call in milliseconds. Defaults to 30000.',
        connectTimeoutMs: 'Timeout per startup request in milliseconds. Defaults to 30000.',
        protocolVersionDiscovery:
          'Probe the modern protocol before the legacy handshake. Defaults to `false`.',
      },
    },
    {
      name: 'McpServer',
      summary: 'One MCP server. The SDK adds its tools under `mcp__<name>__`.',
      members: {
        name: 'A unique name using letters, digits, hyphens or underscores. Do not include `__`.',
        transport: 'How to connect.',
      },
    },
    { name: 'McpTransport', summary: 'A Streamable HTTP endpoint or a local stdio command.' },
    {
      name: 'McpClient',
      summary: 'A client you connected yourself. `createMCPClient` from `@ai-sdk/mcp` returns one.',
      members: {
        instructions: 'What the server sent at connect time, added to the prompt.',
        tools: 'List the tools to add.',
        close: 'End the connection. The plugin calls it when the plugin closes.',
      },
    },
    {
      name: 'McpHttpTransport',
      summary: 'A remote server that understands MCP Streamable HTTP.',
      members: {
        kind: 'Use `http`.',
        url: 'Endpoint URL.',
        headers: 'Request headers, including authorization if needed.',
      },
    },
    {
      name: 'McpStdioTransport',
      summary: 'A local server started by the MCP client.',
      members: {
        kind: 'Use `stdio`.',
        command: 'Executable to launch.',
        args: 'Arguments for the executable.',
        cwd: 'Child process working directory.',
        env: 'Environment variables to add to the MCP client’s limited defaults.',
      },
    },
    {
      name: 'McpPlugin',
      summary: 'A connected plugin. Discover deferred tools with `tool_search`.',
      members: {
        ...slots,
        close: 'Close every source and stop local servers. Safe to call again.',
      },
    },
    {
      name: 'subscriptionsPlugin',
      summary: 'Adds the `subscription` tool for subscribing, listing and unsubscribing.',
      members: { options: 'Providers to expose and how to surface delivery errors.' },
    },
    {
      name: 'SubscriptionsPluginOptions',
      summary: 'An explicit set of event sources. No provider is installed automatically.',
      members: {
        adapters: 'One adapter per unique provider name.',
        onError: 'Receives rejected deliveries. Defaults to reporting the error to stderr.',
      },
    },
    {
      name: 'SubscriptionAdapter',
      summary:
        'Connect your own event source. Return once the listener is installed. Stop it when the signal aborts.',
      members: {
        provider: 'Unique name used by the tool and notice lane.',
        description:
          'Tell the model which events this provider delivers and how to specify the target.',
        subscribe:
          'Check the requested target and register a listener. Call emit for each notice. The signal aborts on unsubscribe, completion or shutdown.',
      },
    },
    {
      name: 'SubscriptionNotice',
      summary: 'One delivery to the subscribing thread. Do not include credentials.',
      members: {
        text: 'Notice body.',
        done: 'Set true on the last delivery to end the subscription.',
      },
    },
    {
      name: 'SubscriptionsPlugin',
      summary:
        'A plugin that keeps watches in this process. It does not restore listeners on restart.',
      members: { ...slots, close: 'Abort all watches and ignore further notices.' },
    },
  ],
}
