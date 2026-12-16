import { defineConfig } from 'orval'

export default defineConfig({
  api: {
    input: {
      target: './openapi.json',
      // Only the endpoints the app calls through the generated hooks
      // (/api/set-icons is fetched by hand; see hooks/useSetIcons.ts).
      filters: {
        operationIds: ['getSets', 'getCardTypes'],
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
