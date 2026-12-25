# Transcript image carousel

Clicking an image in a thread transcript opens a viewer that pages through every image of that thread, in transcript order. The images are image attachments of operator, agent, notice and sub-agent messages, and markdown images. Files that are not images are left out.

A picture the agent read or generated is not in the gallery. It stays inside its collapsed tool call, and clicking it there opens that one picture.
- Web and Mac: previous and next buttons at the edges, the ArrowLeft and ArrowRight keys, and a horizontal touch swipe. A counter shows the position, such as `3 / 20`.
- iOS: a horizontal paging swipe. The header subtitle shows the position, such as `3 of 20`.
- No wrap-around. A gallery of one image shows no arrows and no counter.
- While the current image is zoomed in, a swipe pans the image and does not page.
- Images that arrive during a live turn join the open gallery. The viewer keeps its place by image, not by index.
- When the viewer closes, the transcript scrolls so the last viewed image is centred vertically. If that image sits in a collapsed ended turn, the fold opens first.
- iOS centres the message row that holds the image.

## Clients

The TUI does not have this viewer. It has no in-app image viewer: opening an image hands the file to the operating system's viewer (`apps/tui/src/ui/open-image.ts`), so there is no viewer to page in and no viewer close for the transcript to follow.

iPad hardware arrow keys do not page on iOS. React Native has no key handler without a native module.
