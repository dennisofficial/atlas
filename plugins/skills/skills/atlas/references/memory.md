# Memory

Ask: What would a future session do differently? If the answer is unclear, leave it out. If the operator says to ignore memory, do not read or apply it.

## Choose what to save

| Operator says | What to keep |
| --- | --- |
| “Don’t send the whole log. I only need the failing check and its cause.” | A correction about how to report failures. |
| “Yes, keep showing the migration plan first so I can check downtime.” | A confirmed approach and the reason to repeat it. |
| “Looks good. Run this migration.” | Nothing. Approval for this action is not permission for another. |

Silence is not confirmation. Do not turn a one-time choice into a rule. If the repository already records what changed, save only the missing reason that affects future work. Never store secrets. The notebook of a routine is not a memory: it goes in `NOTES.md` in the routine's folder (`routines.md`).

## Write one claim

Check the index for an existing entry first. Use `user` for durable preferences, `feedback` for corrections and confirmed approaches, `project` for decisions and `reference` for external resources. Choose the narrowest scope that covers the intended work.

For example, if `project/release-rule` already describes the downtime review:

```json
{
  "action": "write",
  "scope": "project",
  "name": "show-migration-plan-before-deploy",
  "type": "feedback",
  "description": "Show the migration plan before deployment for downtime review.",
  "body": "Show the migration plan before deployment.\nWhy: The operator checks expected downtime.\nHow to apply: Include the plan when proposing a migration.\nRelated: project/release-rule"
}
```

A pointer is plain text, not an automatic lookup. Refer only to entries available throughout the source entry's scope. For example, do not put a project pointer in a global entry. Follow a pointer only if it helps with the task:

```json
{ "action": "read", "scope": "project", "name": "release-rule" }
```

## Recheck old constraints

Current evidence wins. If a tool now supports a feature that once required a workaround, verify the change before updating the note. A technical change alone does not cancel an operator preference. Keep the preference if its reason still applies.

Read the entry before you edit it. Use the returned revision and a unique passage. If the revision changed, read the new text before deciding what still needs to change.
