import { API_URL, COMPOSE_PROJECT, FRONTEND_URL } from './env';

/** 執行前確認測試環境已啟動（冒煙 S-2、S-3 的最小版本） */
export default async function globalSetup() {
  const check = async (url: string) => {
    try {
      return (await fetch(url)).ok;
    } catch {
      return false;
    }
  };
  if (!(await check(`${API_URL}/api/health`)) || !(await check(FRONTEND_URL))) {
    throw new Error(
      `測試環境未啟動（${API_URL}、${FRONTEND_URL}）。請先執行：\n` +
        `  docker compose -p ${COMPOSE_PROJECT} --env-file .env.test up -d --build --wait`,
    );
  }
}
