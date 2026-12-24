import { defineConfig } from 'drizzle-kit';

// drizzle-kit settings for `npm run db:generate`. The local-file URL keeps push, migrate and
// studio from reaching a real database past the environment check; db-migrate.ts applies.
export default defineConfig({
  dialect: 'turso',
  schema: './api/_db/schema.ts',
  out: './drizzle',
  dbCredentials: { url: 'file:local.db' },
});
