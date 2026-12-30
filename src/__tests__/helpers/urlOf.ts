/** The address a fetch was asked for, however it was passed. */
export const urlOf = (input: string | URL | Request): string => (input instanceof Request ? input.url : String(input));
