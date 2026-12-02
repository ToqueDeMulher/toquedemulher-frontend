const API_BASE_URL = (import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? "http://localhost:8000" : "")).replace(
  /\/+$/,
  "",
);
const API_PREFIX = import.meta.env.VITE_API_PREFIX ?? "/api/v1";
const DEFAULT_API_TIMEOUT_MS = 15000;

export const AUTH_TOKEN_KEY = "tdm_access_token";
export const REFRESH_TOKEN_KEY = "tdm_refresh_token";
export const AUTH_USER_KEY = "tdm_auth_user";
export const AUTH_UNAUTHORIZED_EVENT = "tdm_auth_unauthorized";

export function getAuthToken() {
  return window.localStorage.getItem(AUTH_TOKEN_KEY);
}

export function resolveApiAssetUrl(path: string) {
  if (/^https?:\/\//.test(path)) return path;
  return `${API_BASE_URL}${path.startsWith("/") ? "" : "/"}${path}`;
}

export function clearAuthStorage() {
  window.localStorage.removeItem(AUTH_TOKEN_KEY);
  window.localStorage.removeItem(REFRESH_TOKEN_KEY);
  window.localStorage.removeItem(AUTH_USER_KEY);
}

function buildUrl(path: string) {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${API_BASE_URL}${API_PREFIX}${normalizedPath}`;
}

function getApiTimeoutMs() {
  const configuredTimeout = Number(import.meta.env.VITE_API_TIMEOUT_MS);

  return Number.isFinite(configuredTimeout) && configuredTimeout > 0
    ? configuredTimeout
    : DEFAULT_API_TIMEOUT_MS;
}

export class ApiError extends Error {
  /** Structured `detail` from the API, when it is an object (e.g. a 409 with the current value). */
  constructor(message: string, public status: number, public detail?: Record<string, unknown>) { super(message); }
}

function parseError(text: string, fallback: string): { message: string; detail?: Record<string, unknown> } {
  if (!text) return { message: fallback };

  try {
    const payload = JSON.parse(text) as {
      detail?: unknown;
      message?: unknown;
      mensagem?: unknown;
    };
    const detail = payload.detail ?? payload.message ?? payload.mensagem;

    if (typeof detail === "string") return { message: detail };
    if (Array.isArray(detail)) return { message: "Verifique os campos informados." };
    if (detail && typeof detail === "object") {
      const record = detail as Record<string, unknown>;
      return { message: typeof record.message === "string" ? record.message : fallback, detail: record };
    }
  } catch {
    return { message: fallback };
  }

  return { message: fallback };
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = getAuthToken();
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => {
    controller.abort();
  }, getApiTimeoutMs());

  if (!headers.has("Content-Type") && !(init.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  if (init.signal?.aborted) {
    controller.abort();
  } else {
    init.signal?.addEventListener("abort", () => controller.abort(), { once: true });
  }

  let response: Response;

  try {
    response = await fetch(buildUrl(path), {
      ...init,
      headers,
      signal: controller.signal,
    });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(
        "A conexão demorou mais que o esperado. Tente novamente.",
      );
    }

    throw new Error("Não foi possível conectar à loja. Confira sua conexão e tente novamente.");
  } finally {
    window.clearTimeout(timeoutId);
  }

  if (!response.ok) {
    const text = await response.text();
    if (response.status === 401) {
      clearAuthStorage();
      window.dispatchEvent(new Event(AUTH_UNAUTHORIZED_EVENT));
    }
    const { message, detail } = parseError(text, "Não foi possível concluir a solicitação. Tente novamente.");
    throw new ApiError(message, response.status, detail);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  if (!text.trim()) {
    return undefined as T;
  }

  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(
      "Não foi possível carregar os dados da loja. Tente novamente.",
    );
  }
}
