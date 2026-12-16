import { defineConfig } from 'orval'

export default defineConfig({
  api: {
    input: {
      target: './openapi.json',
      // Only the endpoints the app calls through the generated hooks
      // (/api/set-icons is fetched by hand; see hooks/useSetIcons.ts).
      filters: {
        operationIds: ['api_sets_api_sets_get', 'api_card_types_api_card_types_get'],
      },
    },
    output: {
      target: './src/api/queries',
      schemas: './src/api/model',
      client: 'react-query',
      mode: 'tags-split',
      clean: true,
      override: {
        mutator: {
          path: './src/api/client.ts',
          name: 'customFetch',
        },
        query: {
          useQuery: true,
          signal: true,
        },
      },
    },
  },
})
