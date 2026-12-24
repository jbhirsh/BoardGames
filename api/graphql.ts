// The one Vercel function (/api/graphql and /api/auth/*): the API bundle that `npm run build`
// writes to api/_bundle/ (vite.config.ts) before Vercel compiles this.
export { default } from './_bundle/graphql.mjs';
