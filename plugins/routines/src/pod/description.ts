export const ROUTINE_DESCRIPTION = [
  "Manage this project's routines; no other project is reachable.",
  'A routine runs a saved prompt in a fresh session, on a repeating cron or one time.',
  'Read cron as five fields (minute, hour, day-of-month, month, weekday) in its IANA zone. A repeating cron runs at most every 5 minutes.',
  '- list names each routine by id, cron, state and next run.',
  '- get reads one routine and its full prompt. Pass routineId.',
  '- create saves a routine: pass name, prompt, cron, timezone. prompt is the whole instruction of a run, so write it to stand alone. For a one-time run, pass once true and a cron that pins the date, such as 30 14 5 1 *; it runs at the next match, then turns off. Check the next run in the reply. model, effort and fast follow the project setting; enabled defaults to true.',
  '- update changes the fields passed beside routineId. enabled false pauses; enabled true resumes and recomputes the next run. A new schedule rearms a finished one-time routine. A null model, effort or fast follows the project default.',
  '- delete removes a routine for good. Its past sessions stay.',
  '- run starts a routine now, off its schedule, in its own session, named in the reply. You do not see its turn; the schedule stays.',
].join(' ')
