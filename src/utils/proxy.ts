import type { AIPayload, ProxyResponse } from '../types';

const DEFAULT_PROXY_URL = 'http://localhost:8787/api/ai';

export async function callAI(
  payload: AIPayload,
  proxyUrl: string = DEFAULT_PROXY_URL
): Promise<ProxyResponse> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60000);

  try {
    const res = await fetch(proxyUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!res.ok) {
      return {
        ok: false,
        error: { code: String(res.status), message: res.statusText },
      };
    }

    const data = await res.json();
    return data as ProxyResponse;
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false, error: { code: 'TIMEOUT', message: '请求超时，请重试' } };
    }
    return {
      ok: false,
      error: {
        code: 'NETWORK',
        message: err instanceof Error ? err.message : '网络错误',
      },
    };
  } finally {
    clearTimeout(timeout);
  }
}
