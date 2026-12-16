import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const extensionManifestPath = path.resolve(currentDir, '../extension/manifest.json');
const fallbackMetaPath = path.resolve(currentDir, './src/constants/extensionMeta.json');

const readJsonFile = (filePath) => JSON.parse(fs.readFileSync(filePath, 'utf8'));
const extensionManifest = fs.existsSync(extensionManifestPath)
  ? readJsonFile(extensionManifestPath)
  : readJsonFile(fallbackMetaPath);

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    __EXTENSION_VERSION__: JSON.stringify(extensionManifest.version),
    __EXTENSION_NAME__: JSON.stringify(extensionManifest.name),
    __EXTENSION_DESCRIPTION__: JSON.stringify(extensionManifest.description),
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor-react',
              test: /node_modules[\\/](react|react-dom|react-router|react-router-dom)[\\/]/,
            },
            {
              name: 'vendor-charts',
              test: /node_modules[\\/](recharts|d3-.*|victory-vendor)[\\/]/,
            },
            {
              name: 'vendor-icons',
              test: /node_modules[\\/]lucide-react[\\/]/,
            },
          ],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.js',
  },
});
