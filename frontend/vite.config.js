import { loadEnv, defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

const workspaceRoot = fileURLToPath(new URL('../', import.meta.url));
function offlineShell() {
  let outputDirectory;
  const onlineOnly = new Set();
  return {
    name: 'learning-offline-shell',
    apply: 'build',
    configResolved(config) { outputDirectory = resolve(config.root, config.build.outDir); },
    generateBundle(_, bundle) {
      // Media requires a fresh server token. Keep the lobby and all shared chunks offline.
      onlineOnly.clear();
      for (const chunk of Object.values(bundle)) {
        if (chunk.type === 'chunk' && chunk.isDynamicEntry && chunk.facadeModuleId?.endsWith('/meetings/MeetingRoom.jsx')) {
          onlineOnly.add('/' + chunk.fileName);
        }
      }
    },
    async closeBundle() {
      const files = ['/index.html', '/manifest.webmanifest', '/noor-mark.svg', '/noor-mark-v2.svg', '/noor-icon-192.png', '/noor-icon-512.png'];
      async function assets(directory, prefix) {
        for (const entry of await readdir(directory, { withFileTypes: true })) {
          const path = directory + '/' + entry.name;
          const url = prefix + '/' + entry.name;
          if (entry.isDirectory()) await assets(path, url);
          else if (!onlineOnly.has(url)) files.push(url);
        }
      }
      await assets(outputDirectory + '/assets', '/assets');
      const shell = await Promise.all(files.map((path) => readFile(outputDirectory + path)));
      const worker = await readFile(outputDirectory + '/service-worker.js', 'utf8');
      const hash = createHash('sha256').update(worker);
      shell.forEach((content) => hash.update(content));
      await writeFile(outputDirectory + '/service-worker.js', 'self.__LEARNING_SHELL__ = ' + JSON.stringify(files) + ';\nself.__LEARNING_CACHE__ = "learning-shell-' + hash.digest('hex').slice(0, 16) + '";\n' + worker);
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, workspaceRoot, ['API_PORT', 'API_PROXY_TARGET', 'WEB_ORIGIN']);
  const developmentOrigin = new URL(env.WEB_ORIGIN || 'http://127.0.0.1:5173');
  return {
    plugins: [offlineShell()],
    esbuild: { jsx: 'automatic' },
    preview: {
      host: '127.0.0.1', port: 5174, strictPort: true,
      proxy: { '/api': env.API_PROXY_TARGET ?? `http://127.0.0.1:${env.API_PORT ?? 3001}` },
    },
    server: {
      host: '127.0.0.1',
      port: Number(developmentOrigin.port || 5173),
      strictPort: true,
      fs: {
        allow: [
          fileURLToPath(new URL('./', import.meta.url)),
          fileURLToPath(new URL('../node_modules/', import.meta.url)),
          fileURLToPath(new URL('../packages/contracts/', import.meta.url)),
        ],
      },
      proxy: {
        '/api': env.API_PROXY_TARGET ?? `http://127.0.0.1:${env.API_PORT ?? 3001}`,
      },
    },
    build: { outDir: 'dist' },
  };
});
