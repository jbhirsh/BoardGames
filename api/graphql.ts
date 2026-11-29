// The one Vercel function, /api/graphql (and /api/auth/*, which vercel.json
// rewrites here): the API itself is api/_api.ts, re-exported.
export { default } from './_api.js';
