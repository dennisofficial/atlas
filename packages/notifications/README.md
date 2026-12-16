# @dltech/atlas-notifications

The device model and the transport port that every notification path uses. The trigger task and
the clients call one interface, and each transport knows only its own protocol. The `/client`
subpath reads a list and a Mac push, and reports presence. The `/server` subpath stores presence in
Redis and sends the pushes.

## Owns

- The device kinds: Web Push, Expo and Mac APNs, and the device shape that a transport receives.
- The transport interface, with `deliver` and `clear`, and its result type.
- The in-app notice: which sessions list row changed, and which notice to show or drop.
- The presence store that the API writes and the trigger task reads.
- The client presence loop that web, Mac and iOS run.
- The Web Push, Expo and APNs transports, each of which signs and posts a message in its own
  protocol.
- The Mac push reader: what a received push means, and which groups to remove.

## Does not own

- The decision to notify or stay silent. `@dltech/atlas-core` owns `notifyPlanOf`, `inAppDueOf`
  and `inAppNoticeOf`, and the `AtlasNotification` shape.
- The persistent device rows. `packages/db` owns them.
- The send tasks. `apps/trigger` owns them.

## Entry points

| Import                               | Use it for                                                      |
| ------------------------------------ | --------------------------------------------------------------- |
| `@dltech/atlas-notifications`        | The device model, the payload keys and the transport interface. |
| `@dltech/atlas-notifications/client` | The in-app notice, the Mac push reader and the presence loop.   |
| `@dltech/atlas-notifications/server` | The presence store, the Web Push, Expo and APNs transports.     |

## Capabilities

### Name a device kind

- `ENotifyDeviceKind`: `WebPush` (`web-push`), `Expo` (`expo`) and `ApnsMac` (`apns-mac`).

### Describe a device

- `NotifyDevice`: a Web Push device puts its endpoint
  in `token` and JSON `{ p256dh, auth }` in `secret`. An Expo or APNs device has `secret: null`.

### Name the payload keys

- `NOTIFY_DATA_SESSION_KEY` (`sessionId`), `NOTIFY_DATA_SEQ_KEY` (`seq`) and
  `NOTIFY_DATA_CLEAR_SESSION_KEY` (`clearSessionId`): the keys of the Expo and APNs payloads.
- `NOTIFY_DATA_ROUTINE_KEY` (`routineId`) and `routineDataOf(notification)`: a routine notice names
  its routine. A client opens the routine for it, never the `sessionId`.
- `NOTIFY_DATA_MOMENT_KEY` (`moment`), `NOTIFY_DATA_SENT_AT_KEY` (`sentAt`) and `NOTIFY_CATEGORY_ID`
  (`atlas-notification`), with `momentDataOf(notification)`: the moment and the send time of a
  notice, and the category of a native notice. A device reports delivery with them.

### Implement a transport

- `NotificationTransport`: one interface with a `kind`, `deliver` and `clear`.
- `NotifyResult`: the `deviceId`, the flag `sent`, the optional flag `gone`, and the optional
  `error` that names why a device was not sent.

### Find the moment in a sessions list

- `InAppRow` holds the session state and the last turn's notification facts. `powerPhase` is `null` before Agent37 reports one. `inAppRowOf` sets `nested` only if the source has both `nested: true` and a `spawnedBy` value.
- `inAppRowOf`: reads a session summary into a row.
- `HeldNotice`: a notice that waits for its turn: the session id, the turn seq and the due time.
- `inAppScanOf(args)` returns notices to show now and held notices to keep. Pass the last row map as `previous`, or `null` for the first list. Supply an ISO time as `now`. Return `false` from `enabled(moment)` to suppress a notice.
- The scan detects no new moment on the first list or for a new row. It detects a newer turn end or a change to a status that waits for the operator. `inAppDueOf` decides whether to show the notice, stay silent or wait.
- `dueNoticesOf`: turns the held notices that are due into moments, and drops the ones a newer
  turn replaced, or whose session runs again. A row whose pod phase is `failed` is not active, so a
  pod that died does not count as running again and its held notice still arrives.
- `earliestDueAt`: the first due time in a held list, so a caller arms one timer.
- `dueDelayMs`: the wait until a due time, never below zero.
- `staleNoticeIdsOf`: gives the session ids whose notice must go: its session opened, or the read
  marker reached its seq.

### Store presence

- `presenceKeyOf`: the Redis hash key of one user, `atlas:v2:presence:<userId>`.
- `PresenceHash`: the Redis commands the store uses. Pass an ioredis client or a fake.
- `writePresence`: writes the field of one client. An away report deletes the field.
- `readPresence`: returns the fresh records only. A record older than 90 s never counts.

### Send Web Push

- `webPushTransport({ vapid, send })`: the `web-push` kind. `vapid` is `publicKey`, `privateKey` and `subject`. Give `send` a `WebPushSender` fake in a spec.
- `deliver` posts `{ type: 'notification', notification }` with a one-day TTL and a topic made from
  the session id, so a second moment replaces the first.
- `clear` posts `{ type: 'clear', sessionId }`, and skips an Apple push host, which needs a visible
  notification for every push.
- A `404` or a `410` is a permanent failure: the device is `gone`. So is a missing or invalid
  secret. Any other failure is transient: the device is unsent, with no `error`, so keep its row.
- `webPushTopicOf(sessionId)` and `WEB_PUSH_TTL_S`: the topic and the lifetime.

### Send Expo push

- `expoTransport({ accessToken, fetch })`: the `expo` kind. `accessToken` is optional. Give `fetch` an `ExpoFetch` fake in a spec.
- `deliver` posts an alert with the title, the body, the `categoryId`, the `collapseId` and the
  `threadId` of the session, and the payload data. `sound` is `'default'` unless the notice is
  silent. It sends at most 100 messages per request.
- `clear` posts `{ contentAvailable: true, data: { clearSessionId } }` with no title and no body.
- A ticket with `status: 'error'` and `details.error === 'DeviceNotRegistered'` reports the device
  `gone`. A refused or unreachable request reports every device of its batch unsent.
- An unsent device carries `error`: the ticket's `details.error`, the code of a refused request
  (`UNAUTHORIZED` when the project needs an access token and none was sent), `http-<status>`, or an
  `EExpoSendError` value.
- `EXPO_PUSH_URL` and `EXPO_PUSH_BATCH_SIZE`: the endpoint and the batch size.

### Send Mac push

- `apnsTransport({ keyP8, keyId, teamId, topic, send, clock })`: the `apns-mac` kind. Give `send` an `ApnsSender` fake in a spec.
- `deliver` posts an alert to `api.push.apple.com/3/device/<token>` with `apns-topic`, `apns-push-type: alert` and the session as `apns-collapse-id`, so a second moment replaces the first.
- `clear` posts `apns-push-type: background` with priority 5 and no alert.
- The provider token is an ES256 JWT of `{ iss: teamId, iat }` with `{ alg, kid }`, cached for 50 minutes.
- A `410`, `Unregistered` or `BadDeviceToken` reports the device `gone`.
- `APNS_ORIGIN`, `APNS_TOKEN_TTL_MS` and `apnsCollapseIdOf(sessionId)`: the host, the token lifetime and the collapse id, cut to 64 bytes.

### Read a Mac push

- `macPushOf(userInfo)` returns `null` for an unknown payload. Use `kind` to distinguish `EMacPush.Clear` from `EMacPush.Notification`. Both include `sessionId`. A notification also carries `seq` and optional `moment` and `sentAt`.
- `groupsToRemove({ history, sessionId | readSessionIds })`: the distinct group ids that a notification history holds for those sessions.

### Report presence from a client

- `startPresenceReports({ read, report, subscribe, clock, every })`: reports on start, on every change and every 30 s while foreground. Set `every` in milliseconds to change the interval. It returns a stop function. The package touches no DOM.
- `read` gives a `PresenceState`: the open `sessionId` or `null`, and the `foreground` flag. `clock` supplies `setInterval` and `clearInterval`.

## Usage

### Show a notice

```ts
import { inAppRowOf, inAppScanOf, earliestDueAt } from '@dltech/atlas-notifications/client'

const rows = summaries.map(inAppRowOf)
const scan = inAppScanOf({ previous, next: rows, held, openSessionId, focused, enabled, now })
const nextTimerAt = earliestDueAt(scan.held)
```

## Rules

- Give each device to the transport of its own kind. The transport does not filter the list.
- Remove a device row only when the transport returns `gone: true`.
- Do not put policy in a transport. The decision belongs to `@dltech/atlas-core`.
- Give each surface the same rows. The web app and the phone read the sessions list.
- Import `/server` only on a server. It needs Redis. Import `/client` in a browser or an app.
- An APNs token is the device token; the transport signs its own provider token.

## See also

- `docs/slices/notifications.md` gives the design.
- `@dltech/atlas-core` gives `AtlasNotification`, `notifyPlanOf` and `inAppNoticeOf`.
