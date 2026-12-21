export const iteratorOf = (
  events: AsyncIterable<{ type: string }> | Iterable<{ type: string }>,
): AsyncIterator<{ type: string }> => {
  if (Symbol.asyncIterator in events)
    return (events as AsyncIterable<{ type: string }>)[Symbol.asyncIterator]()
  const iterator = (events as Iterable<{ type: string }>)[Symbol.iterator]()
  return {
    next: async () => iterator.next(),
    return: async () => iterator.return?.() ?? { done: true, value: undefined },
  }
}
