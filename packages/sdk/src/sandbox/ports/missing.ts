/** The error a filesystem port throws for a path that does not exist, as `node:fs` does. */
export const missingPathError = (path: string): Error =>
  Object.assign(new Error(`ENOENT: no such file or directory '${path}'`), { code: 'ENOENT' })
