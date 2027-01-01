export type Held<T> = { base: T | undefined; edited: T | undefined }

export const isEdited = <T>({ base, edited }: Held<T>): boolean =>
  edited !== undefined && edited !== base

export const mergedValueOf = <T>(args: Held<T> & { fresh: T }): T =>
  args.edited !== undefined && isEdited(args) ? args.edited : args.fresh

export const isClash = <T>(args: Held<T> & { fresh: T }): boolean =>
  isEdited(args) && args.fresh !== args.base && args.fresh !== args.edited

export const heldValueOf = <T>(
  args: Held<T> & { next: T; shown: T; fresh: T },
): { base: T; edited: T } => {
  if (args.next !== args.shown) return { base: args.fresh, edited: args.next }
  if (args.base !== undefined && args.edited !== undefined && isEdited(args)) {
    return { base: args.base, edited: args.edited }
  }
  return { base: args.shown, edited: args.shown }
}
