# Dynamic MCP tool loading across Atlas models

Researched 2026-12-01 against current first-party documentation and installed SDK source. The initial documentation review made no live requests. Implementation was then approved and a read-only synthetic probe verified function-type `additional_tools` through Atlas's actual Codex adapter; that evidence is recorded below.

## Recommendation

**Keep MCP tools dynamic for all tool-capable models, but make discovery change the formal tool definitions in the next request.** Keep Atlas's frequently used native tools and one ordinary discovery function eager. After discovery, register only the selected MCP schemas with the model, and retain those selections in durable thread state. Do not rely on a model calling a tool that appears only as JSON in another tool's text output.

Use one provider-neutral discovery state machine first. A provider adapter may later encode the same loading event with OpenAI `additional_tools` or Anthropic `tool_reference` to preserve the cached prefix. Native OpenAI `tool_search` is optional, not the cross-model contract: it depends on the endpoint, account access, and model. The supported ChatGPT-plan route explicitly rejects it even in client-executed mode. [O1, O2, O3, A1]

The minimum portable exchange is:

```text
Request 1 tools = eager Atlas tools + ordinary tool_search function
Model calls tool_search
Atlas searches its MCP registry and records selected tool identities
Request 2 tools = eager Atlas tools + tool_search + selected MCP schemas
Model calls one of those declared MCP functions
Atlas executes it and returns the ordinary correlated tool result
```

This retains the main token saving: unselected MCP schemas never enter the model context. It costs one discovery round trip and can invalidate prefix caching when the top-level tool list grows. Do not expand all MCP tools for GPT as the default workaround. [O1, O4, A2]

## Measured Atlas tool-definition sizes

The native registry was constructed from the daemon tools, session/config tools, composed plugin pod tools, and discovery wrapper with stub ports and no network calls. `requestSizeOf` confirmed the character sums. Token counts below are estimates at four characters per token, not tokenizer measurements, and exclude provider overhead.

| Native group                | Tools | Description plus compact schema characters | Estimated tokens |
| --------------------------- | ----- | ------------------------------------------ | ---------------- |
| Already eager               | 26    | 28,302                                     | 7,076            |
| Deferred before this change | 14    | 14,587                                     | 3,647            |
| All native                  | 40    | 42,889                                     | 10,723           |

The earlier roughly 2,000-token estimate described only a subset of hidden tools, not the complete native catalogue. The 12 deferred plugin tools measure 10,590 characters, approximately 2,648 tokens; the two deferred configuration tools add another approximately 1,000 tokens. Exposing all native tools adds approximately 3,600 tokens to the present request, rather than making the entire native catalogue cost 2,000 tokens. Adding names and JSON wrapper fields brings the complete native payload estimate to approximately 11,300 tokens.

For comparison, the affected session's 225 MCP tools measured 461,782 characters as function declarations, approximately 115,400 tokens, versus approximately 1,900 tokens for their names-only listing. This is why MCP discovery should remain selective even if native Atlas tools become eager.

## Supported contracts

| Route                                                     | Dynamic loading contract                                                                                        | Constraint                                                                                    |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Public OpenAI Responses with API key                      | Native server/client `tool_search`, or application discovery followed by `additional_tools`, or updated `tools` | Native search requires GPT-5.4 or later                                                       |
| Public OpenAI Responses with supported ChatGPT-plan OAuth | Ordinary function/custom tools in namespaces or supplied through `additional_tools`                             | Native `tool_search` and hosted MCP are unsupported                                           |
| Atlas's existing private Codex endpoint                   | Function-type `additional_tools` verified through the real adapter and GPT-6.1-Sol                              | Native search, namespaces and `defer_loading` were not tested                                 |
| OpenAI Chat Completions                                   | Ordinary discovery function followed by selected function definitions in the next `tools`                       | No documented Responses `tool_search` or `additional_tools` item                              |
| AI Gateway                                                | Ordinary tool-use fallback across tool-capable models                                                           | Native search and `additional_tools` passthrough are not established by generic compatibility |
| Anthropic Messages on supported models/platforms          | `defer_loading` plus native search, or a custom search result containing `tool_reference`                       | Referenced definitions must be supplied in top-level `tools`                                  |

Sources: [O1–O5, V1–V3, A1]. “All models” here means models that support ordinary tool calls, not text-only models; feature support must be decided by route as well as model family.

## OpenAI public Responses API

### Native hosted search

Declare the candidate inventory in `tools`, add `{ "type": "tool_search" }`, and put `defer_loading: true` on selected functions or the MCP-server definition. With namespaces, the flag belongs on member functions, not the namespace. Non-deferred functions remain immediately callable. [O1]

```json
{
  "tools": [
    {
      "type": "namespace",
      "name": "linear",
      "description": "Find and update Linear issues.",
      "tools": [
        {
          "type": "function",
          "name": "list_issues",
          "description": "List Linear issues.",
          "defer_loading": true,
          "parameters": {
            "type": "object",
            "properties": {},
            "additionalProperties": false
          }
        }
      ]
    },
    { "type": "tool_search" }
  ]
}
```

OpenAI performs the search and can emit `tool_search_call`, `tool_search_output`, and then the loaded `function_call` within the same response. Hosted search items use `execution: "server"` and `call_id: null`. This is not an extra application-side discovery request. [O1]

The model initially sees a namespace/server name and description but not its member definitions. Individually deferred functions still expose their names and descriptions, so that arrangement primarily saves parameter-schema tokens. OpenAI recommends namespaces/MCP servers and fewer than ten functions per namespace. Sending the full inventory over HTTP is different from putting the full inventory in the model context. [O1]

### Native client-executed search

Declare a provider-native tool such as:

```json
{
  "type": "tool_search",
  "execution": "client",
  "description": "Find project tools needed for the task.",
  "parameters": {
    "type": "object",
    "properties": { "query": { "type": "string" } },
    "required": ["query"],
    "additionalProperties": false
  }
}
```

The model emits `tool_search_call` and stops. The application returns a **typed input item**, not an ordinary function-result string:

```json
{
  "type": "tool_search_output",
  "execution": "client",
  "call_id": "the-original-search-call-id",
  "status": "completed",
  "tools": [
    {
      "type": "function",
      "name": "list_issues",
      "description": "List Linear issues.",
      "defer_loading": true,
      "parameters": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      }
    }
  ]
}
```

The loaded functions are callable on the next request and later turns without rediscovery, provided the relevant loading history remains available. Returned definitions may be absent from the original request. Preserve the search call/output and their correlation IDs when manually replaying history. API-key integrations may instead use supported server conversation continuation. This native client mode is still **unsupported for public ChatGPT-plan usage**. [O1, O2]

### Application-controlled `additional_tools`

An application can load schemas without native search by inserting this item after an ordinary search result:

```json
{
  "type": "additional_tools",
  "role": "developer",
  "tools": [
    {
      "type": "function",
      "name": "list_issues",
      "description": "List Linear issues.",
      "parameters": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      }
    }
  ]
}
```

These tools become available only after that input position. Preserve that position during replay. This gives a formal append-only loading mechanism, not permission to synthesize an undeclared call from text. `additional_tools` is explicitly listed as supported on the public ChatGPT-plan route; the subsequent synthetic live probe also confirmed function-type support on Atlas's private Codex endpoint. [O1, O2]

The portable alternative is to add the selected full definitions to the next request's ordinary `tools`. OpenAI describes functions as normally declared in every request's `tools`; its standard loop resends definitions with history and outputs. The request schema, not a prose description in the search output, makes the function callable. [O3]

## ChatGPT-plan OAuth is a separate capability surface

The current supported Sign in with ChatGPT flow uses `POST https://api.openai.com/v1/responses`, explicitly **not** ChatGPT `backend-api`. HTTP requests require `store: false`, `stream: true`, an input array with the needed history, and developer messages or instructions rather than explicit system-message items. Omit `previous_response_id` over HTTP. WebSocket continuation is connection-local, not durable provider storage. [O2, O5]

The preview limitation page explicitly says:
- Function/custom tools may be grouped in namespaces or supplied through `additional_tools`.
- Hosted MCP/connectors and Responses `tool_search` are unsupported.
- Client-side execution does not make native `tool_search` supported.
- Codex app-server can run local shell/MCP through ordinary function/custom calls; a configuration emitting native Responses `tool_search` fails. [O2]

These limitations do not conflict with the general API guide: API-key Responses and ChatGPT-plan usage are different routes. A GPT-5.4-or-later model alone does not establish tool-search access.

**Atlas observation:** `apps/api/src/agent/model/providers/openai-model.ts:29–66` still routes OAuth to `https://chatgpt.com/backend-api/codex`, with Codex account/originator headers. API keys use the public endpoint; both use `.responses()` at line 112. The existing fake-fetch contract in `providers/__tests__/openai-model.spec.ts:65–103` verifies those separate URLs. The comment claiming subscription tokens are only valid against the private backend does not describe the newer public registered Sign in with ChatGPT flow. This research does not establish whether Atlas's existing OAuth client/grants qualify for that new flow, and recommends no silent endpoint migration.

## AI SDK and Gateway implications

Atlas's lockfile pins `ai@7.0.180`, `@ai-sdk/openai@4.0.122`, `@ai-sdk/anthropic@4.0.87`, and the `ai` dependency includes `@ai-sdk/gateway@4.0.153` (`bun.lock:1178,1184,3138`). These versions, not an older SDK example, are the relevant installed surface.

Current direct OpenAI-provider documentation supports `openai.tools.toolSearch()`, `providerOptions.openai.deferLoading`, namespaces, and `providerOptions.openai.additionalTools` on ordinary tool-result parts. `additionalTools` emits a developer-role `additional_tools` item immediately after the result. Register the tool in SDK `tools` for validation/execution, and use `providerOptions.openai.omitFromRequestTools: true` to avoid declaring it eagerly on the wire. The installed SDK option requires complete function entries, including `parameters`; a name-only entry fails client validation. The SDK then resolves entries against registered definitions and serializes those definitions. Preserve result provider options and namespace metadata on replay. [S1]

Installed-source confirmation: `apps/api/node_modules/@ai-sdk/openai/src/responses/openai-responses-prepare-tools.ts:36–54` defines `deferLoading`, `omitFromRequestTools`, and namespace options; `convert-to-openai-responses-input.ts:1592–1606` emits `additional_tools` after grouped tool results. This proves serializer support, not private Codex backend support. The direct-provider docs explicitly say AI Gateway support for this representation is not guaranteed. [S1]

Chat Completions documents function/custom tool declarations, not native Responses search or positioned `additional_tools`. Use the ordinary discovery/update-tools loop there. Some current OpenAI model families require Responses for tool calls; changing to Chat Completions is not a universal fix. [O3, O4]

Vercel documents both OpenAI-compatible Chat Completions and Responses endpoints, and ordinary function/tool loops across providers. Its Responses overview lists function tools and history items but does not promise native `tool_search` or positioned `additional_tools`; compatibility is not evidence of full passthrough. Atlas currently uses `createGateway(...).languageModel(...)`, not the public OpenAI SDK pointed at Gateway (`apps/api/src/agent/model/providers/gateway-model.ts:19–35`). Test that actual SDK route, not only Gateway's alternate REST surface. [V1–V3, S1]

## Anthropic's official contract

Anthropic Messages has native regex/BM25 search types `tool_search_tool_regex_20251119` and `tool_search_tool_bm25_20251119`. Supply the full tool inventory on every request and set `defer_loading: true` for deferred tools. Keep the search tool and commonly needed tools non-deferred. The server returns `tool_reference` blocks, expands them into definitions inline, and preserves the original tool prefix. [A1, A2]

A custom ordinary search tool can return a standard `tool_result` whose content includes `{ "type": "tool_reference", "tool_name": "list_issues" }`. Every referenced tool must have a matching top-level definition, normally deferred. Missing definitions produce HTTP 400. This is not equivalent to returning schema text. Preserve native server search blocks unchanged in history; do not return a client `tool_result` for a server-tool call ID. [A1]

The detailed compatibility table lists current models and older supported models back to the 4.5 generation; it explicitly excludes Opus 4.1 and earlier. The same page's broad “All models” availability badge is less precise, so use its detailed compatibility section and platform conditions. This is a Messages API contract, not evidence that Claude-plan OAuth or every Gateway route accepts it. [A1]

## Cache tradeoffs and state requirements

The following are implementation recommendations inferred from the documented contracts, not claims that Atlas already implements them:
- Keep eager Atlas declarations stable. Keep selected MCP declarations in deterministic first-discovery order. Avoid replacing selections after every search; keep the accumulated selected subset until rewind or an explicit availability change.
- The portable fallback changes top-level tools when a new schema loads. Since tools are part of the prefix, this can invalidate history cache and, on OpenAI, affect preserved reasoning. A small selected subset still saves context, but measure realized cost rather than promising that fewer tokens always means lower cost. Native search and positioned `additional_tools` append loaded definitions, preserving the earlier prefix. [O1, O6, S1]
- Avoid repeating full schemas in ordinary search-result text when they will also be sent as formal definitions. Return short useful search results and carry loading metadata separately.
- Record the selected identities and their loading position durably before the next model request. Keep call IDs, results, provider options, namespaces, and native loading items needed to reconstruct equivalent wire input. Do not keep discovery state only in a live host registry.
- On host restart/replay, rebuild the selected set without rerunning a completed discovery operation or duplicating a tool's side effects. Include discovery in normal exactly-once tool-call recovery.
- Compaction must deliberately retain/reconstruct selected definitions or reset them and require rediscovery. Do not assume a prose summary of a search result recreates callable tools. Positioned native loading items need explicit preservation or reconstruction at the new context boundary; no documentation reviewed establishes that arbitrary custom compaction preserves this automatically.
- Rewind/fork must derive selection from the retained history, not the current host's accumulated set. A rewind before discovery must remove that discovery's activation; one after it must retain activation. Keep registry availability separate from historical activation.
- Permission/connection changes should update what Atlas can actually execute. Native OpenAI docs warn that removing a loaded tool by editing its old loading output breaks cache from that point. Treat cache loss as acceptable when the capability really changes, not as a reason to expose unavailable tools. [O1]
- For direct Anthropic, stable deferred inventory plus `tool_reference` avoids moving tool definitions into the cached prefix. Deferred tools cannot themselves carry `cache_control`; put the breakpoint on a non-deferred tool. [A1, A2]

## Verification required before calling the implementation complete

Use fake HTTP responses and Atlas's real provider adapters, not a fake model that can emit any name. Intercept final serialized JSON with the existing provider `fetch` seam. No model call is needed for these tests.
1. Request one contains eager native tools and ordinary search only; unselected MCP parameter schemas are absent from the entire model-facing wire input.
2. Inject a normal search function call, execute real discovery, and inspect request two: the selected schemas appear formally in `tools`, or at the correct typed loading position; unrelated schemas remain absent.
3. For direct OpenAI append-only loading, assert eager top-level `tools` is unchanged, `additional_tools.role` is `developer`, and its position is immediately after the correlated search result. Assert no provider-native `type: "tool_search"` slips into the OAuth fallback.
4. Inject a selected MCP call and prove execution, result correlation, and subsequent reuse. Verify SDK warnings and namespace round-trip, not just the human-readable schema text.
5. Serialize, restore into a fresh host, compact, fork, and rewind before/after discovery. Verify callable declarations and loading-item order, including partial tool-call recovery. This is durable work, so the implementation needs Atlas's normal handoff/fault coverage.
6. Run the same discovery scenario through public OpenAI API-key, existing private Codex OAuth, Gateway, Anthropic, and any other shipped tool-capable adapters with their real serializers. A generic registry test cannot prove provider acceptance.
7. Later, separately approved live acceptance checks are needed to establish actual private-backend/Gateway support and cache economics. Use synthetic read-only tools, consume the terminal completion event, and compare full eager loading against selected loading on input tokens, cache reads/writes, cost, and discovery latency. These live checks were explicitly outside this research brief.

## Live Codex verification

After implementation approval, five sequential requests ran through Atlas's existing `createOpenAiModel`, GPT-6.1-Sol, and the current ChatGPT OAuth credential. The probe read only the operator's account/connection rows, did not refresh the token, and created no session or database rows. It used only synthetic local echo tools, never real MCP actions.
- Every request returned HTTP 200 with `stream: true` and `store: false`.
- The model first called the ordinary `catalog_search` function on its own.
- The correlated result loaded only `probe_project_tool` in a developer-role `additional_tools` item immediately after `function_call_output`.
- Top-level `tools` still contained only `catalog_search`; an unrelated registered-but-omitted function appeared nowhere on the wire.
- The model then called `probe_project_tool` with the correct nonce. After its local echo result, the final request replayed the loading item and finished normally.
- An ordinary top-level function-call control also succeeded.

This proves the required function-type loading path on the current private Codex backend. It does not establish native `tool_search`, namespace loading, or `defer_loading` support there. It also exposed the SDK's requirement for complete `additionalTools` entries rather than name-only references.

## Evidence gaps

No live Gateway, Anthropic native-search, or cache-cost comparison was performed. Namespace/native-search support on Atlas's private Codex endpoint remains unverified. No reviewed Gateway source promises those native features for Atlas's `@ai-sdk/gateway` route. New public ChatGPT-plan OAuth eligibility for Atlas's existing grants is unconfirmed. No reliable release boundary was established for when the SDK first added these features; this report applies to the installed versions and docs observed on 2026-12-01, not to older versions. Public GPT native-search support begins at 5.4; Anthropic's documented search tool version remains `20251119` across the supported model list.

## Primary sources

- **O1:** OpenAI, [Tool search](https://developers.openai.com/api/docs/guides/tools-tool-search), including hosted/client modes, namespaces, `additional_tools`, history, and cache behavior.
- **O2:** OpenAI, [Sign in with ChatGPT: Preview limitations](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations), scoped to public ChatGPT-plan usage and Codex app-server with that flow.
- **O3:** OpenAI, [Function calling](https://developers.openai.com/api/docs/guides/function-calling), ordinary declaration/result loop, namespaces, model restrictions, and preserved reasoning requirements.
- **O4:** OpenAI, [Chat Completions create reference](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create), supported tool and message shapes.
- **O5:** OpenAI, [Sign in with ChatGPT: Models and inference](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference), supported public endpoint and streaming contract.
- **O6:** OpenAI, [Prompt caching](https://developers.openai.com/api/docs/guides/prompt-caching), prefix changes, append-only tool loading, compaction, and model-dependent pricing/measurement.
- **A1:** Anthropic, [Tool search tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-search-tool), native types, custom references, inventory/replay contract, and detailed model compatibility.
- **A2:** Anthropic, [Tool use with prompt caching](https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-use-with-prompt-caching), deferred definitions and cache hierarchy.
- **S1:** Vercel AI SDK, [OpenAI provider](https://ai-sdk.dev/providers/ai-sdk-providers/openai#load-tools-after-an-ordinary-tool-result), direct-provider native search, namespace/metadata handling, registered additional tools, and explicit Gateway caveat.
- **V1:** Vercel, [OpenAI Responses API with AI Gateway](https://vercel.com/docs/ai-gateway/sdks-and-apis/responses), advertised supported surface and stateless HTTP behavior.
- **V2:** Vercel, [OpenAI Chat Completions API](https://vercel.com/docs/ai-gateway/sdks-and-apis/openai-chat-completions), compatibility scope.
- **V3:** Vercel, [AI Gateway Tool Use and Function Calling](https://vercel.com/docs/ai-gateway/inputs-and-tools/tool-use), cross-provider ordinary tool declaration/execution/result loop.
