import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

// 開發時把 /api（以及 Swagger 文件）代理到後端，前端程式一律使用相對路徑 /api，不需處理 CORS。
// 後端不在 8000 時：在 frontend/.env.local 設定 VITE_PROXY_TARGET=http://localhost:8001
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  const target = env.VITE_PROXY_TARGET || 'http://localhost:8000';
  return {
    plugins: [react()],
    server: {
      port: Number(env.VITE_DEV_PORT || 5173),
      proxy: {
        '/api': target,
        '/docs': target,
        '/openapi.json': target,
      },
    },
  };
});
