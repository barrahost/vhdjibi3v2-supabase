import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import type { Plugin } from 'vite';

// Numéro de version de chaque déploiement : l'appli installée (PWA) le compare à /version.json
// pour se recharger toute seule quand une nouvelle version est en ligne.
const BUILD_ID = process.env.CF_PAGES_COMMIT_SHA?.slice(0, 12) || String(Date.now());

function versionFile(): Plugin {
  return {
    name: 'bergerie-version-file',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD_ID }) });
    },
  };
}

export default defineConfig(({ command }) => ({
  define: {
    __BUILD_ID__: JSON.stringify(command === 'build' ? BUILD_ID : 'dev'),
  },
  plugins: [
    react(),
    versionFile(),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
  build: {
    sourcemap: true,
    outDir: 'dist',
  },
  server: {
    port: 8080,
    cors: { origin: '*' },
  },
}));
