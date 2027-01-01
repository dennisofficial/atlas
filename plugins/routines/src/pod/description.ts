export const ROUTINE_DESCRIPTION = [
  "Manage this project's routines; no other project is reachable.",
  'A routine runs a saved prompt in a fresh session, on a repeating cron or one time.',
  'cron is five fields (minute, hour, day, month, weekday) in its IANA zone; a repeating one runs at most every 5 minutes.',
  '- list names each routine by id, cron, state and next run.',
  '- get reads one routine and its full prompt.',
  '- create saves a routine: name, prompt, cron, timezone. A run gets only the prompt, so make it stand alone. For one run, pass once true and a cron that pins the date, such as 30 14 5 1 *. model, effort and fast default to the project setting. publisher atlas-bot commits and opens PRs as the Atlas bot.',
  '- update changes the fields passed. enabled false pauses; true resumes and recomputes the next run. A new schedule rearms a finished one-time routine. A null model, effort or fast follows the project default.',
  '- delete removes a routine for good. Its past sessions stay.',
  '- run starts a routine now in a new session named in the reply. You do not see its turn.',
  "- read_folder copies a routine's notes and files to a local directory; changes there are never uploaded. To leave it something, add a backlog item.",
].join(' ')
