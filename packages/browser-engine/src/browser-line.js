const LINE_SEPARATORS = /[\r\n\v\f\u0085\u2028\u2029]+/g

export const oneLine = (value) => String(value ?? '').replace(LINE_SEPARATORS, ' ')
