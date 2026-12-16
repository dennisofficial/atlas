# Session file links on iOS

Links to session files open in Atlas's native file viewer. The native Back button returns to the transcript or previous file, including when the link came from a sub-agent.
- `/atlas/home/context/artifacts/report.md` and `$ATLAS_CONTEXT_DIR/artifacts/report.md` open a mirrored context file.
- A captured file link opens the saved copy the host stored when the message arrived, never the signed Blob URL. The saved copy offers Download, Copy link and, when the capture points at this session's own file, Open latest. A capture from another session offers no latest copy.
- A link inside a Markdown file resolves relative to that file. For example, `../evidence/audit.json` from `artifacts/report.md` opens `evidence/audit.json` in the same scope.
- A checkout path opens the matching checkout. Relative transcript paths use the newest checkout; links inside a checkout file keep that checkout unless they name another absolute checkout path.
- Mirrored context images use the existing image preview. Checkout reads support text and code; a file that the API cannot preview shows its refusal reason inside Atlas.
- Website, email and telephone links keep their normal system behavior. A session path is never passed to the system browser as a URL.

The shared resolver is in `@dltech/atlas-core`. The native Markdown renderer exposes a generic `onLinkPress` callback; it does not know Atlas paths or routes.
