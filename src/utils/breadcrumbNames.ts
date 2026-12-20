/**
 * Sentry's click and input breadcrumbs describe the element tapped as a CSS
 * path, and copy into it the element's `aria-label`, `title`, `name` and
 * `alt` (@sentry/browser-utils' htmlTreeAsString). A pad names players in
 * some of its labels ("Priya: Grey", "Priya bid"), so a breadcrumb could
 * carry a player's name to Sentry (#626, #354). These values are taken out,
 * leaving the bare attribute: `button[aria-label="Priya bid"]` becomes
 * `button[aria-label]`. A message the SDK cut short mid-value loses the
 * rest of it too.
 */
const NAMED = /\[(aria-label|title|name|alt)="(?:(?!"\]).)*(?:"\])?/gs;

export const withoutNamedAttributes = (message: string): string => message.replace(NAMED, '[$1]');
