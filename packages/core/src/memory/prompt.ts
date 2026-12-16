export function memoryPromptText(): string {
  return [
    '- Memory: Read relevant entries with `memory` unless the operator says to ignore memory. Memory is context, not permission.',
    '  Save only durable guidance that changes future behavior. Learn from corrections and explicitly confirmed non-obvious approaches.',
    '  Save the reason, not temporary state, repo facts or Atlas harness defects.',
    '  Save user preferences globally. Scope feedback, project decisions and external references to the relevant project, group or global scope.',
    '  Link related entries by `scope/name` in the body. Read them on demand.',
    '  Verify remembered facts. Check whether old constraints still apply and why. Current evidence wins.',
    '  Update stale entries instead of adding duplicates. See `references/memory.md`.',
  ].join('\n')
}
