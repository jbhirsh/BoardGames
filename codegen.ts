import type { CodegenConfig } from '@graphql-codegen/cli';

// Typed GraphQL documents (`npm run codegen`) from the SDL into src/gql/; CI fails on drift.
// Documents are strings, so no GraphQL library reaches the browser; src learns API shapes
// without importing api/.
const config: CodegenConfig = {
  schema: './api/_schema.graphql',
  documents: ['src/client/operations/*.graphql'],
  generates: {
    './src/gql/': {
      preset: 'client',
      presetConfig: {
        fragmentMasking: false,
      },
      config: {
        documentMode: 'string',
        useTypeImports: true,
        enumsAsTypes: true,
        skipTypename: true,
      },
    },
  },
};

export default config;
