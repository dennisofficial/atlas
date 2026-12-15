# @dltech/atlas-api-router

The typed tRPC client of the Atlas API, and the SSE transport for a session stream. Every client
reaches the API through this package. No client imports `apps/api`.

## Owns

- `AppRouter`: the type of the API router.
- `createApiClient`: the tRPC client, with an HTTP link and a subscription link.
- The failure helpers that read a tRPC error.
- `sessionStreamTransport`: the follow and list streams of a session, and its older events page.

## Does not own

- The procedures and their input and output schemas. `apps/api` defines them.
- The session state that a client builds from the stream. `@dltech/atlas-client` owns it.
- The stream frame schema. `@dltech/atlas-protocol` owns it.

## Entry points

| Import                             | Use it for                                                                     |
| ---------------------------------- | ------------------------------------------------------------------------------ |
| `@dltech/atlas-api-router`         | The router type, the API client, the failure helpers and the stream transport. |
| `@dltech/atlas-api-router/testing` | Spec helpers that read the body a client sent, as the API reads it.            |

## Capabilities

- `sessions.list` can search archived sessions across projects or within one project. A `sessionId` lookup includes archived sessions after sandbox cleanup. `sessions.archive` with `archived: false` restores the original session.
- `projectResources.recentCommits` returns the primary repository’s recent commits and a link to the full history for the project branch.

### Call the API

- `createApiClient(options)`: returns an `ApiClient`. It speaks to `<baseUrl>/v1/trpc` over HTTP,
  and it uses an SSE subscription link for a subscription procedure. `credentials` defaults to
  `'same-origin'`. `token` goes in a `Bearer` header, and `clientVersion` goes in an
  `atlas-client-version` header. Use `fetchFn` in `ApiClientOptions` to supply a custom HTTP transport.
- A subscription carries those headers only when you pass `EventSource` in the options. The default
  `EventSource` sends no custom header to the API.
- `skills.list` and `skills.layered` do not count usage. Call `skills.usage` with the same scope for
  the counts. A failed usage call must not block the list.
- `api.googleAccount.beginLink.mutate({})` returns the start link that links Google.
  `api.desktopAuth.beginGoogleReauth.mutate({ redirectUri, state, codeChallenge, codeChallengeMethod: 'S256' })`
  starts a fresh Google confirmation through the PKCE authorize and exchange flow. Both need the
  session of the user.
- The client limits `GET` queries to `QUERY_DEADLINE_MS` (10 seconds), including the body read.
  Set `queryDeadlineMs` to change the limit. Mutations keep the caller's abort signal without this deadline.
- `httpStatusOf(failure)`: the HTTP status of a failed call, or `undefined`.
- `detailsOf(failure)`: the error details of a failed call, or `undefined`.
- `controlPlaneError(failure)`: a plain `Error` for a failure from the control plane.

### Follow a session

- `sessionStreamTransport({ client, surface?, browser?, handleUnauthorized? })`: returns a
  `SessionStreamTransport`. `follow(input, handlers)` subscribes to one session stream, resumes it
  from the sequence and hash in `input`, and returns a `SessionStreamSubscription` with `close()`.
  The transport sets `STREAM_PROTOCOL_VERSION` and adds `surface` and `browser` when supplied.
  It passes cache telemetry through unchanged. `list(handlers)`
  follows the session list. `events({ sessionId, threadId?, afterSeq, limit })` reads one page of
  older events, and returns the events and the next sequence.
- `SessionStreamFollowInput`, `SessionStreamTransport`: the follow input and the transport type.
- `SessionStreamHandlers`: `handleFrame`, `handleFailure` and `handleEnd`.
- The transport parses every frame with `streamServerMessageSchema` before it calls the handler.

### Read a sent body in a spec

- `trpcBodyOf(text)`: the input that a `createApiClient` request body carries. It parses the JSON
  and unwraps the base64 body. An empty text is `undefined`.
- `unwrappedBodyOf(parsed)`: unwraps a parsed `{ atlasB64 }` body. Any other value comes back
  unchanged.

## Usage

Adapted from `apps/web/src/features/sessions/data/session-stream.ts`:

```ts
import { sessionStreamTransport } from '@dltech/atlas-api-router'
import { EStreamSurface } from '@dltech/atlas-protocol'
import { createStreamConnection, systemStreamScheduler } from '@dltech/atlas-client/stream'

import { api } from '@/lib/api-client'
import { sharedQueryClient } from '@/lib/query-client'
import { SESSION_QUERY_KEY } from '@/lib/use-session-query'

import { sessionEventSchema, sessionEventTypes, sessionViews } from '../registered-plugins'

const handleSignedOut = (): void => {
  void sharedQueryClient().invalidateQueries({ queryKey: [SESSION_QUERY_KEY] })
}

const connection = createStreamConnection({
  transport: sessionStreamTransport({
    client: api,
    surface: EStreamSurface.Web,
    handleUnauthorized: handleSignedOut,
  }),
  scheduler: systemStreamScheduler,
  eventSchema: sessionEventSchema,
  knownEventTypes: sessionEventTypes,
  views: sessionViews,
})
connection.connect()
```

## Rules

- Do not import `apps/api`. Import `AppRouter` from this package.
- Keep this package browser-safe. A spec scans the sources and fails on a Node-only import.
- Let `createApiClient` send the body. It base64-wraps a JSON body.
- `nestjs-trpc` generates the router type. Do not edit the generated file.

## See also

- `apps/api` owns the router that the generated type describes.
