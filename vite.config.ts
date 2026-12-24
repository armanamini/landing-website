import { defineConfig } from 'vite'

export default defineConfig({
  build: { rolldownOptions: { input: ['index.html', 'world.html', 'admin.html'] } },
  // the dev server hands out files from this folder; people's phone numbers are not among them
  server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/data/**'] } },
  plugins: [{
    name: 'api',
    async configureServer(server) {
      const { apiFromEnv } = await import('./server/api.ts')
      server.middlewares.use(apiFromEnv())
    },
  }],
})
