// The pictures of the pieces a game's rules name (#836), as plain discs, for the browser tests and the GIFs. The real
// ones are only in the databases.

/** The `rulePictures` answer to a request for `names`. */
export const pieceDiscs = (names: unknown) =>
  (names as string[]).map((name) => ({
    name,
    image: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" preserveAspectRatio="none"><circle cx="32" cy="32" r="32" fill="hsl(${(name.length * 47) % 360} 40% 45%)"/></svg>`)}`,
    dark: null,
  }));
