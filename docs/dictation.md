# Dictation

Dictation streams the operator's speech to `microsoft/mai-transcribe-2-streaming` through the Vercel AI Gateway and writes the words into the composer.

## Who gets it

Dictation is a conditional feature. It runs on the operator's own AI Gateway key, the active `gateway` provider account. Atlas holds no AI key of its own for it and never falls back to one. An operator without a gateway key does not get dictation: no mic button and no notice.
- `dictation.availability` answers `{ available }` for the signed-in user. A surface shows the mic only when it is true.
- `dictation.token` mints a single-use transcription token with the user's key. With no key it refuses with a 412 carrying `DICTATION_NEEDS_GATEWAY_KEY_CODE`. Only a stale client reaches that refusal.

The API code is `apps/api/src/api/cloud/dictation`. The wire contract is `packages/wire/src/dictation-wire.ts`.

## Surfaces

Only the iOS app has dictation (`apps/mobile/src/thread/composer/dictation`). It reads `dictation.availability` on mount and when the app returns to the foreground, keeps the last answer per user, and hides the mic until the API says yes.

Web, Mac and the TUI have no dictation. Web and Mac have no microphone capture in the composer, and a terminal has no microphone input. They read nothing about dictation, so the conditional changes nothing there.
