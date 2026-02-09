import { apiFetch, buildApiUrl } from "./api.js";

const TOKEN_KEY = "asl_tokens";

export function getTokens() {
  const raw = localStorage.getItem(TOKEN_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function setTokens(tokens) {
  localStorage.setItem(TOKEN_KEY, JSON.stringify(tokens));
}

export function clearTokens() {
  localStorage.removeItem(TOKEN_KEY);
}

export async function login(username, password) {
  const response = await fetch(buildApiUrl("/token/"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(detail || "Login failed");
  }
  const data = await response.json();
  setTokens(data);
  return data;
}

export async function refreshTokens(refresh) {
  const response = await fetch(buildApiUrl("/token/refresh/"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh }),
  });
  if (!response.ok) {
    clearTokens();
    return null;
  }
  const data = await response.json();
  setTokens({ access: data.access, refresh });
  return { access: data.access, refresh };
}

export async function authedJsonFetch(path, payload) {
  const response = await apiFetch(
    path,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    true
  );
  return response;
}
