# @byatlas/agent-sdk

Run a coding agent inside a Node.js or Bun application with the Vercel AI SDK. No Atlas Cloud account is required.

[Quickstart](https://docs.byatlas.io/sdk/getting-started) | [Guides](https://docs.byatlas.io/sdk) | [Plugins](https://docs.byatlas.io/sdk/plugins) | [Cookbooks](https://docs.byatlas.io/sdk#cookbooks) | [API reference](https://docs.byatlas.io/sdk/reference) | [Examples](https://github.com/dennisofficial/atlas/tree/main/packages/sdk/examples)

[Send a screenshot or a PDF](https://docs.byatlas.io/sdk/conversations#send-an-image-or-a-file), [control tool execution](https://docs.byatlas.io/sdk/controls), [connect Vercel AI SDK UI](https://docs.byatlas.io/sdk/ai-sdk), [stream a saved or remote run](https://docs.byatlas.io/sdk/ui-stream), [draw tool calls](https://docs.byatlas.io/sdk/tool-parts) or [build your own tool rows](https://docs.byatlas.io/sdk/headless), [answer Slack mentions](https://docs.byatlas.io/sdk/chat), [test your agent without a model key](https://docs.byatlas.io/sdk/testing), [keep secrets out of the store and the screen](https://docs.byatlas.io/sdk/redaction), [emit OpenTelemetry spans](https://docs.byatlas.io/sdk/telemetry) or [troubleshoot a turn](https://docs.byatlas.io/sdk/troubleshooting).

## For coding agents

Prefer the documentation shipped with the installed version:
- `node_modules/@byatlas/agent-sdk/docs/README.md` lists the guides.
- `node_modules/@byatlas/agent-sdk/docs/headless.md` covers the tool-call view model and the unstyled React and React Native tool rows, with the full parts reference in `docs/headless-react.md` and `docs/headless-react-native.md`.
- `node_modules/@byatlas/agent-sdk/docs/styled-cards.md` installs Atlas Cloud's styled tool-call cards with the shadcn CLI.
- `node_modules/@byatlas/agent-sdk/docs/reference.md` lists the root signatures, options and return types. One `docs/reference-<entry>.md` page covers each subpath.
- `node_modules/@byatlas/agent-sdk/examples/` contains complete, typechecked examples.

When your client doesn't discover package instructions automatically, add this line to your project's `AGENTS.md`:

> Before using `@byatlas/agent-sdk`, read `node_modules/@byatlas/agent-sdk/AGENTS.md` and the relevant local guides.

## Analytics

Anonymous analytics are enabled by default. See [what is collected and how to opt out](https://docs.byatlas.io/sdk/analytics).
