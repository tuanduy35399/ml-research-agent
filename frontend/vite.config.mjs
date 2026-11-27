import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [tailwindcss()],
  server: {
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
  // The standalone export inlines its stylesheet and must carry its fonts too.
  build: { assetsInlineLimit: (path) => path.endsWith('.woff2') ? true : undefined },
});
