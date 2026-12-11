/** The same keys as the English text, with any wording. */
export type Translation<T> = { [K in keyof T]: T[K] extends string ? string : Translation<T[K]> };
