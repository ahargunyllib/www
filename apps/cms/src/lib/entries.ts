/** Object.entries that keeps the key type, for the registries in @www/contracts. */
// Object.entries types its keys as string; the registries are object literals with exactly these keys.
export const entriesOf = <T extends Record<string, unknown>>(object: T) =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  Object.entries(object) as [keyof T & string, T[keyof T]][];
