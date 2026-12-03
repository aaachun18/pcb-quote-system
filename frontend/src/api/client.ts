/**
 * API client。型別全部取自 openapi-typescript 產生的 schema.d.ts（npm run gen:api）。
 * 前端不實作任何計價或交期公式，即時試算也呼叫後端。
 */
import type { components } from './schema';

type Schemas = components['schemas'];

export type QuoteInput = Schemas['QuoteInput'];
export type QuoteCalculation = Schemas['QuoteCalculationOut'];
export type Quote = Schemas['QuoteOut'];
export type QuoteList = Schemas['QuoteListOut'];
export type Options = Schemas['OptionsOut'];
export type StatusUpdate = Schemas['StatusUpdateIn'];
type ErrorResponse = Schemas['ErrorResponse'];
type ValidationErrorResponse = Schemas['HTTPValidationError'];

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isErrorResponse(body: unknown): body is ErrorResponse {
  return isRecord(body) && isRecord(body.detail) && typeof body.detail.code === 'string';
}

function isValidationError(body: unknown): body is ValidationErrorResponse {
  return isRecord(body) && Array.isArray(body.detail);
}

async function toApiError(resp: Response): Promise<ApiError> {
  let body: unknown = null;
  try {
    body = await resp.json();
  } catch {
    // 非 JSON 回應
  }
  if (isErrorResponse(body)) {
    return new ApiError(resp.status, body.detail.code, body.detail.message);
  }
  if (isValidationError(body)) {
    const fields = (body.detail ?? []).map((d) => d.loc.slice(1).join('.')).filter(Boolean);
    const suffix = fields.length ? `（${[...new Set(fields)].join('、')}）` : '';
    return new ApiError(resp.status, 'VALIDATION_ERROR', `輸入資料格式不正確${suffix}`);
  }
  return new ApiError(resp.status, 'HTTP_ERROR', `伺服器錯誤（HTTP ${resp.status}），請稍後再試。`);
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let resp: Response;
  try {
    resp = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...init?.headers },
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new ApiError(0, 'NETWORK_ERROR', '無法連線到伺服器，請確認後端是否已啟動。');
  }
  if (!resp.ok) throw await toApiError(resp);
  return (await resp.json()) as T;
}

export interface ListQuotesParams {
  status?: Schemas['QuoteStatus'];
  page: number;
  pageSize: number;
}

export const api = {
  getOptions: () => request<Options>('/api/options'),

  previewQuote: (input: QuoteInput, signal?: AbortSignal) =>
    request<QuoteCalculation>('/api/quotes/preview', {
      method: 'POST',
      body: JSON.stringify(input),
      signal,
    }),

  createQuote: (input: QuoteInput) =>
    request<Quote>('/api/quotes', { method: 'POST', body: JSON.stringify(input) }),

  listQuotes: ({ status, page, pageSize }: ListQuotesParams) => {
    const params = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
    if (status) params.set('status', status);
    return request<QuoteList>(`/api/quotes?${params.toString()}`);
  },

  getQuote: (id: number) => request<Quote>(`/api/quotes/${id}`),

  updateStatus: (id: number, body: StatusUpdate) =>
    request<Quote>(`/api/quotes/${id}/status`, { method: 'PATCH', body: JSON.stringify(body) }),
};
