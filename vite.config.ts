import { defineConfig, normalizePath, type Plugin } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';

const host = process.env.TAURI_DEV_HOST;

/**
 * Lets the project build and run from a folder whose path contains "#".
 * Vite treats everything after "#" in a module id as a URL fragment, so this
 * plugin resolves and loads those files itself, and reloads the page on save
 * because Vite cannot match the changed file to a module.
 */
function resolveHashSafe(): Plugin {
  const exts = ['.ts', '.js', '.svelte', '.mjs', '.css', '.json'];
  let root = '';
  return {
    name: 'resolve-hash-safe',
    enforce: 'pre',
    configResolved(config) {
      root = config.root;
    },
    resolveId(source, importer) {
      // The dev server asks for files by URL, for example "/src/main.ts?t=1".
      if (root.includes('#') && source.startsWith('/') && !source.startsWith('/@') && !source.includes('?svelte')) {
        const [, urlPath, query] = source.match(/^([^?]*)(.*)$/)!;
        const file = path.join(root, urlPath);
        if (fs.existsSync(file) && fs.statSync(file).isFile()) return normalizePath(file) + query;
      }
      if (!importer || !source.startsWith('.')) return null;
      const cleanImporter = importer.split('?')[0];
      const decodedImporter = cleanImporter.includes('%23')
        ? decodeURIComponent(cleanImporter)
        : cleanImporter;
      if (!decodedImporter.includes('#')) return null;
      const base = path.resolve(path.dirname(decodedImporter), source);
      if (fs.existsSync(base) && fs.statSync(base).isFile()) return normalizePath(base);
      for (const ext of exts) {
        if (fs.existsSync(base + ext)) return normalizePath(base + ext);
      }
      for (const ext of exts) {
        const idx = path.join(base, 'index' + ext);
        if (fs.existsSync(idx)) return normalizePath(idx);
      }
      return null;
    },
    load(id) {
      // Component styles and other "?" ids belong to the plugin that made them.
      const file = id.replace(/\?(v|t|import)\b.*$/, '');
      if (!file.includes('#') || file.includes('?') || file.startsWith('\0')) return null;
      return fs.existsSync(file) && fs.statSync(file).isFile() ? fs.readFileSync(file, 'utf8') : null;
    },
    handleHotUpdate({ file, server }) {
      if (!file.includes('#')) return;
      server.moduleGraph.invalidateAll();
      server.ws.send({ type: 'full-reload' });
      return [];
    },
  };
}

export default defineConfig({
  plugins: [resolveHashSafe(), svelte()],
  base: './',
  // Vite cannot track its bundled libraries under a "#" path either.
  cacheDir: process.cwd().includes('#') ? path.join(os.tmpdir(), 'layers-vite-cache') : undefined,
  clearScreen: false,
  server: {
    port: 1424,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: 'ws',
          host,
          port: 1425,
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
