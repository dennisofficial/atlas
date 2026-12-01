# Attachment upload recovery

Failed attachments in the web, Mac and mobile composers keep their original source bytes while the composer stays open. Select **Retry** on the failed attachment to upload it again without pasting or picking it again. The attachment keeps its identity and preview, resets upload progress and prevents another retry while an attempt is running. Remove remains available. A failed attachment must be retried or removed before sending.

The web and Mac composers share the same implementation. Mobile retains its picked URI or Blob. Source bytes are local composer state, not a new durable upload queue: this change does not recover an unfinished upload after closing or reloading the app.

The TUI does not gain an attachment-chip Retry button. Its file-path attachment workflow is unchanged. The shared API crash fixes and client stream recovery apply to the TUI too.

## Connection recovery

A session that is still catching up must receive transcript progress, not only heartbeats. After 40 seconds without a catch-up page, the client reconnects from its saved cursor. A live, idle session remains healthy while heartbeats arrive. Transient internal stream errors also reconnect with the existing backoff. Semantic errors such as a missing session remain visible instead of being retried automatically.

## API failure handling

Closing a daemon connection can reject a pending call after its caller has stopped waiting. The transport observes its returned promise without changing the rejection seen by a caller that awaits it, so an abandoned call does not terminate the API process.

A service-event handler that cannot load history logs the failure and remains eligible to retry instead of leaving an unhandled rejection. This contains the API crash; it does not fabricate or repair a missing history blob.

No setup-breaking change or data migration is required.
