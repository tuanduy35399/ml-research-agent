import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { existsSync, readFileSync } from 'node:fs';
import { URL } from 'node:url';

// The full repository build reads the backend's static policy without importing Python or .env.
const settings = new URL('../agent_service/src/settings.py', import.meta.url);
const searchPolicy = existsSync(settings) ? readFileSync(settings, 'utf8').match(/class SearchLimits:\r?\n((?: {4}[^\n]+\n)+)/)?.[1] : undefined;
const searchLimit = (name) => Number(searchPolicy?.match(new RegExp(`^    ${name}: int = ([1-9]\\d*)\\s*$`, 'm'))?.[1]) || null;

export default defineConfig({
  plugins: [tailwindcss()],
  define: {
    __WORKFLOW_SEARCH_LIMIT__: JSON.stringify(searchLimit('per_agent')),
    __WORKFLOW_PARALLEL_AGENTS__: JSON.stringify(searchLimit('parallel_agents')),
  },
  server: {
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
  // The standalone export inlines its stylesheet and must carry its fonts too.
  build: { assetsInlineLimit: (path) => path.endsWith('.woff2') ? true : undefined },
});
