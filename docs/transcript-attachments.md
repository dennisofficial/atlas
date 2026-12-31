# Transcript attachments

The host keeps a durable copy of every image and file link a message names, and each surface renders that copy. An agent does not copy anything, and a session is not restricted to its context folder.

## What is captured

- An image destination that is a bare local path (`./shot.png`, `/atlas/home/...`, `$ATLAS_CONTEXT_DIR/...`), a `file:` URL, or an image over `http(s)`/`data:`.
- A video shown with image syntax (`![demo](demo.mp4)`) at a local path. The extension decides: `.mp4`, `.mov`, `.m4v` or `.webm`. A video at an `http(s)` URL is not captured.
- A link destination that is a bare local path or a `file:` URL. An `http(s)` link stays a link: it is not captured and not rewritten.
- Inline and reference-style Markdown alike. A reference definition shared by an image and a normal link is resolved per use, so the image is captured and the link is not.

Extraction walks the message Markdown the host already has. Unknown schemes, fragment-only destinations, protocol-relative URLs and `javascript:` are not captured. The message text is stored byte for byte; the captures ride beside it as `Attachment[]` on the same event, so the transcript reads exactly as the model wrote it.

Each capture carries `source`, the semantic Markdown destination used by the renderer, with character entities and Markdown escapes resolved. `reference: true` marks a destination the host captured from Markdown automatically. Explicit uploads do not set that marker.

## Durable snapshots

- A capture is written before its event is committed, so a committed event always has its blobs.
- Images use the existing content-addressed picture store. Files and videos use stable per-message upload objects; retries reuse the same snapshot, but separate messages can store separate copies of identical file bytes.
- Identity is the thread and the event position (`threadId:seq`), so the same path in two messages is two snapshots, and a retried append lands on the same upload id.
- A capture failure never fails the append. The message arrives without that capture, and the surface shows the honest state below.

## Rendering

- Web and Mac draw captured images inline. Mobile shows an image link in the prose and one cached thumbnail below it. The terminal opens stored image URLs in the browser rather than drawing bitmaps.
- Captured file links open the saved version in the Atlas file viewer on web, Mac and iOS. The terminal opens the same Atlas link in a browser. Copy Link points to the session with the upload ID and filename, not an expiring storage URL. Opening the link requires the owner's account and does not depend on the original message being in the loaded page.
- Download requests a fresh URL for the full saved file. Web and Mac load that URL in a hidden frame, because the Mac app sends a cross-origin `<a download>` to the default browser. A picture in the media store has no file name in its URL, so web, Mac, iOS and the terminal save it under the attachment's name. Open latest is a separate action for a resolvable source in the same live session. A missing snapshot never silently switches to the current file. Archived sessions can still read the saved copy.
- Images show a loading state while Atlas signs the URL. Stored file links do not need a signed URL to open the viewer.
- Web offers Retry when signing a stored URL fails. Retry is a user action; nothing polls.
- An uncaptured same-session file link can open the current file in Atlas when the session viewer can resolve it. It is labelled `(not cached)` and does not claim to be a historical snapshot. Uncaptured paths from another session never resolve against the receiving session's files.
- An image the host never captured shows "Image not available" with its source on its own line, instead of fetching an original remote URL.
- Web avoids duplicate cards for inline captured references. Mobile keeps one thumbnail for a captured image because native prose cannot embed that bitmap. Explicit uploads keep their attachment cards.

## Videos

- Web, Mac and iOS play a shown video in place with the native controls. The image viewer does not page through videos.
- A video in the context folder that has no capture plays from the context mirror.
- A signed URL expires while a video is on screen. The player asks for a fresh URL once when loading fails and continues from the same time. If the fresh URL does not play either, the message shows "Video could not play". The rule is `packages/client/src/transcript/video-source.ts`.
- iOS reports no error when storage refuses a loaded video: the player stays in `loading`. The app then asks the URL for one byte (`apps/mobile/src/thread/components/url-refused.ts`) and renews the URL only when that request is refused, so ordinary buffering does not reload the video.
- On iOS a picture or a video draws as its own block (`picture` in `IMarkdownSources`), because a view inside a selectable text run gets no height. In a list or a table it shows as its label.
- A new signature for the same stored object does not reload the player, so a turn that ends does not restart a playing video.
- iOS cannot play `.webm`. An H.264 `.mp4` plays on every client that shows video.
- The terminal cannot draw video. It shows the label and the path, as it does for an image.

## The context panel is separate

The session context panel still reads the live context folder and still updates as files change there. Transcript captures are independent snapshots taken when the message is appended; they do not follow later edits to the file, and the panel does not read them.

## Limits

- Images and files keep the existing media-store validation and upload size limits; capturing a reference does not bypass them. A captured video follows the file limit (100 MB), not the image limit.

- Historical messages are not backfilled. A message appended before this behavior existed has no capture, and if its source is gone nothing can be recovered; the transcript shows the honest missing state.
- An image the host could not read at append time is not retried in the background. Only a new message captures again.
