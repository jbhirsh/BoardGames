/**
 * Sentry breadcrumbs copy tapped elements' `aria-label`, `title`, `name` and `alt`
 * (htmlTreeAsString), which can name players (#626, #354). Values are stripped, leaving bare
 * attributes, including truncated ones.
 */
const NAMED = /\[(aria-label|title|name|alt)="(?:(?!"\]).)*(?:"\])?/gs;

export const withoutNamedAttributes = (message: string): string => message.replace(NAMED, '[$1]');
