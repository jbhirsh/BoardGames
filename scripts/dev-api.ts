// The API on the dev server (#780). `npm run dev` answers /api itself, from a local database (dev-data.ts), where it
// used to have no API and so no games. Builds, previews and tests don't get the plugin.

import type { IncomingMessage, ServerResponse } from 'node:http';
import { loadEnv, type Plugin, type ViteDevServer } from 'vite';

type Handler = (req: IncomingMessage, res: ServerResponse) => Promise<void>;

/**
 * dev-data.ts, named here by shape alone. An import of it, even of its types, would count its fixture as one of the
 * build's files. vercel-ignore.test.ts refuses that for a file a preview skips.
 */
interface DevData {
  prepareDevData: (env: NodeJS.ProcessEnv, path: string) => Promise<unknown>;
}

/** Where the dev server's database is, unless `DEV_DB_PATH` names another. */
const DEV_DATA_PATH = 'node_modules/.cache/dev-data.db';

/** The data first, as the API reads its database from the environment as it loads. */
async function load(server: ViteDevServer): Promise<Handler> {
  const { prepareDevData } = (await server.ssrLoadModule('/scripts/dev-data.ts')) as DevData;
  const own = process.env.DEV_DB_PATH ?? loadEnv(server.config.mode, server.config.root, '').DEV_DB_PATH;
  await prepareDevData(process.env, own || DEV_DATA_PATH);
  return ((await server.ssrLoadModule('/api/_api.ts')) as { default: Handler }).default;
}

export function devApi(): Plugin {
  return {
    name: 'dev-api',
    apply: (_, { command, mode }) => command === 'serve' && mode === 'development',
    configureServer(server) {
      let handler: Promise<Handler> | undefined;
      server.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next();
        // A load that failed is tried again by the next request.
        handler ??= load(server).catch((err: unknown) => {
          handler = undefined;
          throw err;
        });
        handler.then((answer) => answer(req, res)).catch(next);
      });
    },
  };
}
