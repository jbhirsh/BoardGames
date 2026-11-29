// The one Vercel function, /api/graphql (and /api/auth/*, which vercel.json
// rewrites here): the API (api/_api.ts) as one bundle, which `npm run build`
// writes to api/_bundle/ (vite.config.ts's `api` environment) before Vercel
// compiles this file and traces what the bundle leaves to Node.
export { default } from './_bundle/graphql.mjs';
