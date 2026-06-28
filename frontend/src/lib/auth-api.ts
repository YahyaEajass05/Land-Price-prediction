import type { LoginInput, PasswordUpdateInput, ProfileInput, RegisterInput } from "@/lib/auth-schemas";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:5000/api";
const AUTH_STORAGE_KEY = "land-price-prediction-auth";

export type AuthUser = {
  _id: string;
  name: string;
  email: string;
  role: "user" | "admin";
  status: "active" | "disabled";
  phone?: string;
  location?: string;
  lastLoginAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
};

export type AuthSession = {
  token: string;
  user: AuthUser;
};

type ApiErrorBody = {
  message?: string;
  details?: unknown;
};

export class ApiRequestError extends Error {
  status: number;
  details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.details = details;
  }
}

async function parseApiError(response: Response) {
  const body = (await response.json().catch(() => ({}))) as ApiErrorBody;
  return new ApiRequestError(
    response.status,
    body.message ?? `Request failed with status ${response.status}.`,
    body.details,
  );
}

async function postAuth(path: "/auth/login" | "/auth/register", payload: LoginInput | RegisterInput) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw await parseApiError(response);
  }

  return (await response.json()) as AuthSession;
}

export function login(payload: LoginInput) {
  return postAuth("/auth/login", payload);
}

export function register(payload: RegisterInput) {
  return postAuth("/auth/register", payload);
}

export function getCurrentUser(token: string) {
  return apiGet<{ user: AuthUser }>("/auth/me", token);
}

export function updateProfile(token: string, payload: ProfileInput) {
  return apiPatch<{ user: AuthUser }, ProfileInput>("/auth/profile", token, payload);
}

export function updatePassword(
  token: string,
  payload: Pick<PasswordUpdateInput, "currentPassword" | "newPassword">,
) {
  return apiPatch<{ message: string }, Pick<PasswordUpdateInput, "currentPassword" | "newPassword">>(
    "/auth/password",
    token,
    payload,
  );
}

export function saveAuthSession(session: AuthSession) {
  window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
}

export function readAuthSession(): AuthSession | null {
  if (typeof window === "undefined") {
    return null;
  }

  const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw) as AuthSession;
  } catch {
    window.localStorage.removeItem(AUTH_STORAGE_KEY);
    return null;
  }
}

export function clearAuthSession() {
  window.localStorage.removeItem(AUTH_STORAGE_KEY);
}

export async function apiGet<T>(path: string, token: string): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    throw await parseApiError(response);
  }

  return (await response.json()) as T;
}

export async function apiPost<T, TPayload extends object>(
  path: string,
  token: string,
  payload: TPayload,
): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw await parseApiError(response);
  }

  return (await response.json()) as T;
}

export async function apiPatch<T, TPayload extends object>(
  path: string,
  token: string,
  payload: TPayload,
): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw await parseApiError(response);
  }

  return (await response.json()) as T;
}

export async function apiDelete(path: string, token: string): Promise<void> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    throw await parseApiError(response);
  }
}
