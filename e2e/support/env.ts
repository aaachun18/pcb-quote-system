/**
 * 測試環境設定與資料重置。
 *
 * 所有值都可用環境變數覆寫：
 *   E2E_COMPOSE_PROJECT  compose 專案名稱（預設 pcb-quote-test）
 *   E2E_ENV_FILE         compose 設定檔，相對專案根目錄（預設 .env.test）
 *   E2E_BASE_URL         前端網址（預設 http://localhost:<FRONTEND_PORT>）
 *   E2E_API_URL          後端網址（預設 http://localhost:<BACKEND_PORT>）
 *   E2E_RESET            設為 0 時不自動重置資料，改為檢查目前資料是否符合前置條件
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const COMPOSE_PROJECT = process.env.E2E_COMPOSE_PROJECT || 'pcb-quote-test';
export const ENV_FILE = process.env.E2E_ENV_FILE || '.env.test';

function readEnvFile(file: string): Record<string, string> {
  const full = path.join(ROOT, file);
  if (!fs.existsSync(full)) return {};
  const out: Record<string, string> = {};
  for (const line of fs.readFileSync(full, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

export const ENV = readEnvFile(ENV_FILE);
export const FRONTEND_URL = process.env.E2E_BASE_URL || `http://localhost:${ENV.FRONTEND_PORT || '5173'}`;
export const API_URL = process.env.E2E_API_URL || `http://localhost:${ENV.BACKEND_PORT || '8000'}`;
export const RESET_ENABLED = process.env.E2E_RESET !== '0';

/** 測試規格書 3.2 的資料前置條件：PC-S＝6 筆範例資料，PC-E＝空資料庫 */
export type DataPrecondition = 'PC-S' | 'PC-E';

function compose(args: string[], extraEnv: Record<string, string> = {}) {
  try {
    execFileSync('docker', ['compose', '-p', COMPOSE_PROJECT, '--env-file', ENV_FILE, ...args], {
      cwd: ROOT,
      stdio: 'pipe',
      env: { ...process.env, ...extraEnv },
    });
  } catch (e) {
    const err = e as { stderr?: Buffer; stdout?: Buffer };
    throw new Error(`docker compose ${args.join(' ')} 失敗：
${err.stderr?.toString() ?? ''}${err.stdout?.toString() ?? ''}`);
  }
}

/** 取得報價單總數；容器剛啟動時埠號轉發可能慢一步，失敗會重試最多 30 秒 */
async function quoteTotal(): Promise<number> {
  const deadline = Date.now() + 30_000;
  for (;;) {
    try {
      const r = await fetch(`${API_URL}/api/quotes?page=1&page_size=1`);
      if (r.ok) return (await r.json()).total;
      if (Date.now() > deadline) throw new Error(`GET /api/quotes → ${r.status}`);
    } catch (e) {
      if (Date.now() > deadline) throw e;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}

/**
 * 讓資料庫回到指定的前置條件。
 * 會執行 `docker compose down -v`（刪除測試資料庫 volume），所以拒絕對開發環境 pcb-quote 執行。
 */
export async function ensurePrecondition(pc: DataPrecondition): Promise<void> {
  const expected = pc === 'PC-S' ? 6 : 0;
  if (RESET_ENABLED) {
    if (COMPOSE_PROJECT === 'pcb-quote') {
      throw new Error('拒絕重置開發環境 pcb-quote；請使用測試環境專案（預設 pcb-quote-test）。');
    }
    console.log(`\n[e2e] 重置測試資料 → ${pc}（docker compose -p ${COMPOSE_PROJECT} down -v / up --wait）`);
    compose(['down', '-v']);
    compose(['up', '-d', '--wait'], { SEED_SAMPLE_DATA: pc === 'PC-S' ? 'true' : 'false' });
  }
  const total = await quoteTotal();
  if (total !== expected) {
    throw new Error(
      `前置條件 ${pc} 不成立：目前 ${total} 筆，預期 ${expected} 筆。` +
        (RESET_ENABLED ? '' : '（E2E_RESET=0，請先手動重置，見 docs/測試環境設定文件.md 5.3）'),
    );
  }
}

/** 在 MySQL 容器內執行 SQL，回傳以 tab 分隔的資料列（不含表頭） */
export function sql(query: string): string[][] {
  const out = execFileSync(
    'docker',
    [
      'exec',
      `${COMPOSE_PROJECT}-mysql-1`,
      'mysql',
      '--default-character-set=utf8mb4',
      '-N',
      '-B',
      `-u${ENV.MYSQL_USER || 'pcb_quote'}`,
      `-p${ENV.MYSQL_PASSWORD || 'change-me'}`,
      ENV.MYSQL_DATABASE || 'pcb_quote',
      '-e',
      query,
    ],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
  );
  return out
    .split(/\r?\n/)
    .filter(Boolean)
    .map((l) => l.split('\t'));
}
