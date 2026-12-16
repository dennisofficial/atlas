# Transcript attachments

The host keeps a durable copy of every image and file link a message names, and each surface renders that copy. An agent does not copy anything, and a session is not restricted to its context folder.

## What is captured

- An image destination that is a bare local path (`./shot.png`, `/atlas/home/...`, `$ATLAS_CONTEXT_DIR/...`), a `file:` URL, or an image over `http(s)`/`data:`.
- A link destination that is a bare local path or a `file:` URL. An `http(s)` link stays a link: it is not captured and not rewritten.
- Inline and reference-style Markdown alike. A reference definition shared by an image and a normal link is resolved per use, so the image is captured and the link is not.

Extraction walks the message Markdown the host already has. Unknown schemes, fragment-only destinations, protocol-relative URLs and `javascript:` are not captured. The message text is stored byte for byte; the captures ride beside it as `Attachment[]` on the same event, so the transcript reads exactly as the model wrote it.

Each capture carries `source`, the semantic Markdown destination used by the renderer, with character entities and Markdown escapes resolved. `reference: true` marks a destination the host captured from Markdown automatically. Explicit uploads do not set that marker.

## Durable snapshots

- A capture is written before its event is committed, so a committed event always has its blobs.
- Images use the existing content-addressed picture store. Files use stable per-message upload objects; retries reuse the same snapshot, but separate messages can store separate copies of identical file bytes.
- Identity is the thread and the event position (`threadId:seq`), so the same path in two messages is two snapshots, and a retried append lands on the same upload id.
- A capture failure never fails the append. The message arrives without that capture, and the surface shows the honest state below.

## Rendering

- Web and Mac draw captured images inline. Mobile shows an image link in the prose and one cached thumbnail below it. The terminal opens stored image URLs in the browser rather than drawing bitmaps.
- Captured file links open the saved version in the Atlas file viewer on web, Mac and iOS. The terminal opens the same Atlas link in a browser. Copy Link points to the session with the upload ID and filename, not an expiring storage URL. Opening the link requires the owner's account and does not depend on the original message being in the loaded page.
- Download requests a fresh URL for the full saved file. Open latest is a separate action for a resolvable source in the same live session. A missing snapshot never silently switches to the current file. Archived sessions can still read the saved copy.
- Images show a loading state while Atlas signs the URL. Stored file links do not need a signed URL to open the viewer.
- Web offers Retry when signing a stored URL fails. Retry is a user action; nothing polls.
- An uncaptured same-session file link can open the current file in Atlas when the session viewer can resolve it. It is labelled `(not cached)` and does not claim to be a historical snapshot. Uncaptured paths from another session never resolve against the receiving session's files.
- An image the host never captured shows "Image not available" with its source on its own line, instead of fetching an original remote URL.
- Web avoids duplicate cards for inline captured references. Mobile keeps one thumbnail for a captured image because native prose cannot embed that bitmap. Explicit uploads keep their attachment cards.

## The context panel is separate

The session context panel still reads the live context folder and still updates as files change there. Transcript captures are independent snapshots taken when the message is appended; they do not follow later edits to the file, and the panel does not read them.

## Limits

- Images and files keep the existing media-store validation and upload size limits; capturing a reference does not bypass them.

- Historical messages are not backfilled. A message appended before this behavior existed has no capture, and if its source is gone nothing can be recovered; the transcript shows the honest missing state.
- An image the host could not read at append time is not retried in the background. Only a new message captures again.
