export const BACKLOG_DESCRIPTION = [
  "This project's backlog: one ordered list of work items that sessions and the operator share. item is an item number, which never changes.",
  '- Every session of the project sees who holds an item and which files: look at the claims before you start work.',
  '- list shows the open items in rank order. query and states search every state, dropped ones too. In a routine run it shows the items of that routine; routine takes a routine id, all or none.',
  '- read shows one item: evidence, decision, sessions and history.',
  '- add takes title and problem. Search first, with routine all, so nothing is added twice. Give evidence as path:line.',
  '- update changes title, problem, evidence, routine or place, links pullRequest, or sets state dropped, shipped or found. Drop a ruled-out finding with its reason, so it stays ruled out.',
  '- claim before you change code: area names the files or folders you will change. A refusal names who has the item or works in those files.',
  '- release gives the item back; leave a note.',
  '- ask puts a question to the operator, with options, recommended and why. The claim ends. The answer arrives as a message in the main thread of this session: do other work or end your turn, never poll.',
].join(' ')
