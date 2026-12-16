/** The update that renames one seat: `setNames(renameSeat(i, name))`. */
export const renameSeat = (index: number, name: string) => (names: string[]) =>
  names.map((n, i) => (i === index ? name : n));
