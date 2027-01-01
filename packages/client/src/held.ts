export type Held<T> = { base: T | undefined; edited: T | undefined }

type Same<T> = (left: T, right: T) => boolean

type Compared<T> = { same?: Same<T> | undefined }

export const CHANGED_ELSEWHERE = 'Changed elsewhere. Saving keeps your choice.'

export const UNTOUCHED_FIELD: Held<never> = { base: undefined, edited: undefined }

const identical = <T>(left: T, right: T): boolean => left === right

export const isEdited = <T>({ base, edited, same = identical }: Held<T> & Compared<T>): boolean =>
  edited !== undefined && (base === undefined || !same(edited, base))

export const mergedValueOf = <T>(args: Held<T> & Compared<T> & { fresh: T }): T =>
  args.edited !== undefined && isEdited(args) ? args.edited : args.fresh

export const isClash = <T>(args: Held<T> & Compared<T> & { fresh: T }): boolean => {
  const same = args.same ?? identical
  if (args.edited === undefined || !isEdited(args)) return false
  if (args.base !== undefined && same(args.fresh, args.base)) return false
  return !same(args.fresh, args.edited)
}

export const heldValueOf = <T>(
  args: Held<T> & Compared<T> & { next: T; shown: T; fresh: T },
): { base: T; edited: T } => {
  const same = args.same ?? identical
  if (!same(args.next, args.shown)) return { base: args.fresh, edited: args.next }
  if (args.base !== undefined && args.edited !== undefined && isEdited(args)) {
    return { base: args.base, edited: args.edited }
  }
  return { base: args.shown, edited: args.shown }
}

export const patchedHeldOf = <T>({
  held,
  fresh,
  next,
  same,
}: Compared<T> & { held: Held<T>; fresh: T; next: T | undefined }): Held<T> =>
  next === undefined
    ? held
    : heldValueOf({
        ...held,
        next,
        shown: mergedValueOf({ ...held, fresh, same }),
        fresh,
        same,
      })
