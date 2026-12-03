/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** API 的基底網址；留空時使用相對路徑 /api（由 Vite 或 nginx 代理到後端）。 */
  readonly VITE_API_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
