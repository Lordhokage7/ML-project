const API_BASE =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api";

export function buildApiUrl(path) {
  if (!path.startsWith("/")) {
    return `${API_BASE}/${path}`;
  }
  return `${API_BASE}${path}`;
}

export async function apiFetch(path, options = {}, auth = false) {
  const { getTokens, refreshTokens } = await import("./auth.js");
  const tokens = getTokens();

  const headers = new Headers(options.headers || {});
  if (auth && tokens?.access) {
    headers.set("Authorization", `Bearer ${tokens.access}`);
  }

  const response = await fetch(buildApiUrl(path), {
    ...options,
    headers,
  });

  if (response.status !== 401 || !auth || !tokens?.refresh) {
    return response;
  }

  const refreshed = await refreshTokens(tokens.refresh);
  if (!refreshed?.access) {
    return response;
  }

  const retryHeaders = new Headers(options.headers || {});
  retryHeaders.set("Authorization", `Bearer ${refreshed.access}`);

  return fetch(buildApiUrl(path), {
    ...options,
    headers: retryHeaders,
  });
}
