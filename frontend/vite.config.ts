import { loadEnv, defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const workspaceRoot = fileURLToPath(new URL('../', import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, workspaceRoot, ['API_PORT', 'API_PROXY_TARGET']);
  return {
    server: {
      host: '127.0.0.1',
      proxy: {
        '/api': env.API_PROXY_TARGET ?? `http://127.0.0.1:${env.API_PORT ?? 3001}`,
      },
    },
    build: { outDir: 'dist' },
  };
});
