export function memoryPromptText(): string {
  return [
    '- Memory: Read relevant entries with `memory` unless the operator says to ignore them. Memory is context, not permission to expand the task.',
    '  Verify remembered facts before use. Current evidence wins. Update stale entries instead of adding duplicates.',
    '  Save durable user preferences globally. Scope feedback, project decisions and external references to the relevant project, group or global scope.',
    '  Save the reason, not temporary state, facts from the repo or Atlas harness defects.',
  ].join('\n')
}
