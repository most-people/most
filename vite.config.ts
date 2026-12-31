import { defineConfig, type Plugin } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'
import { requiredStaticRoutes } from './scripts/static-routes.mjs'

// The dev server serves JSON as a JS module but keeps `with { type: 'json' }`
// on dynamic imports, so the browser rejects the MIME type and the import
// fails (e.g. avatar styles in server/src/utils/avatar.js). Node needs the
// attribute and the production build inlines the JSON, so strip it in dev only.
const DYNAMIC_JSON_IMPORT_ATTRIBUTE =
  /import\(\s*(['"][^'"]+\.json['"])\s*,\s*\{\s*with:\s*\{\s*type:\s*['"]json['"]\s*\}\s*,?\s*\}\s*\)/g

const stripDevJsonImportAttributes = (): Plugin => ({
  name: 'most:strip-dev-json-import-attributes',
  apply: 'serve',
  enforce: 'pre',
  transform(code, id) {
    if (id.includes('/node_modules/') || !code.includes("type: 'json'")) {
      return null
    }
    const stripped = code.replace(DYNAMIC_JSON_IMPORT_ATTRIBUTE, 'import($1)')
    return stripped === code ? null : { code: stripped, map: null }
  },
})

export default defineConfig({
  plugins: [
    stripDevJsonImportAttributes(),
    tanstackStart({
      pages: requiredStaticRoutes.map(path => ({ path })),
      spa: {
        enabled: true,
      },
      prerender: {
        enabled: true,
        autoStaticPathsDiscovery: true,
        autoSubfolderIndex: true,
        concurrency: 1,
        crawlLinks: true,
        // The source archive is added after the build; it is not a page.
        filter: ({ path }) => !path.endsWith('.zip'),
        failOnError: true,
      },
    }),
    react(),
  ],
  resolve: {
    alias: {
      '~server': fileURLToPath(new URL('./server', import.meta.url)),
      '~': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 3000,
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 3000,
  },
  build: {
    outDir: 'out',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        strictExecutionOrder: true,
        codeSplitting: {
          groups: [
            {
              name: 'scalar',
              test: /node_modules[\\/]@scalar[\\/]/,
              priority: 20,
              minSize: 40 * 1024,
              maxSize: 400 * 1024,
              includeDependenciesRecursively: true,
            },
          ],
        },
      },
    },
  },
})
