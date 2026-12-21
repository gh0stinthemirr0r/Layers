import { defineConfig, type Plugin } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import path from 'node:path';
import fs from 'node:fs';

const host = process.env.TAURI_DEV_HOST;

function resolveHashSafe(): Plugin {
  const exts = ['.ts', '.js', '.svelte', '.mjs', '.css', '.json'];
  return {
    name: 'resolve-hash-safe',
    enforce: 'pre',
    resolveId(source, importer) {
      if (!importer || !source.startsWith('.')) return null;
      const cleanImporter = importer.split('?')[0];
      const decodedImporter = cleanImporter.includes('%23')
        ? decodeURIComponent(cleanImporter)
        : cleanImporter;
      const base = path.resolve(path.dirname(decodedImporter), source);
      if (fs.existsSync(base) && fs.statSync(base).isFile()) return base;
      for (const ext of exts) {
        if (fs.existsSync(base + ext)) return base + ext;
      }
      for (const ext of exts) {
        const idx = path.join(base, 'index' + ext);
        if (fs.existsSync(idx)) return idx;
      }
      return null;
    },
  };
}

export default defineConfig({
  plugins: [resolveHashSafe(), svelte()],
  base: './',
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: 'ws',
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ['**/src-tauri/**'],
    },
  },
  envPrefix: ['VITE_', 'TAURI_ENV_*'],
  build: {
    target: process.env.TAURI_ENV_PLATFORM === 'windows' ? 'chrome105' : 'safari13',
    minify: !process.env.TAURI_ENV_DEBUG ? 'esbuild' : false,
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
    chunkSizeWarningLimit: 1200,
  },
});
