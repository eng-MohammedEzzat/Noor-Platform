import { loadEnv, defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const workspaceRoot = fileURLToPath(new URL('../', import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, workspaceRoot, ['API_PORT', 'API_PROXY_TARGET', 'WEB_ORIGIN']);
  const developmentOrigin = new URL(env.WEB_ORIGIN || 'http://127.0.0.1:5173');
  return {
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
