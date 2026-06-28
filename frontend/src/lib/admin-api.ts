import { apiDelete, apiGet, apiPatch, apiPost, type AuthUser } from "@/lib/auth-api";
import type { PredictionOutput, PredictionStatus } from "@/lib/dashboard-api";

export type AdminUser = AuthUser & {
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string | null;
};

export type AdminUserRoleFilter = "all" | AdminUser["role"];
export type AdminUserStatusFilter = "all" | AdminUser["status"];

export type AdminUserSummary = {
  total_users: number;
  active_users: number;
  disabled_users: number;
  admin_users: number;
  new_users_last_30_days: number;
};

export type AdminPredictionRecord = {
  _id: string;
  user?: Pick<AuthUser, "_id" | "name" | "email" | "role" | "status"> | null;
  input: {
    village?: string;
    District?: string;
    Perches?: number;
    Land_Type?: string;
    Distance_To_Town_km?: number;
  };
  output?: PredictionOutput;
  status: PredictionStatus;
  errorMessage?: string;
  modelName?: string;
  latencyMs: number;
  createdAt: string;
  updatedAt: string;
};

export type AdminPredictionStatusFilter = "all" | PredictionStatus;

export type AdminPredictionSummary = {
  total_predictions: number;
  successful_predictions: number;
  failed_predictions: number;
  success_rate_percent: number;
  average_latency_ms: number;
  max_latency_ms: number;
  min_latency_ms: number;
};

export type PaginatedResponse<T> = {
  page: number;
  limit: number;
  total: number;
  items: T[];
};

export type AdminUsersResponse = PaginatedResponse<AdminUser> & {
  summary?: AdminUserSummary;
};

export type AdminPredictionsResponse = PaginatedResponse<AdminPredictionRecord> & {
  summary?: AdminPredictionSummary;
};

export type AdminDailyUsage = {
  _id: string;
  count: number;
  successful: number;
  failed: number;
};

export type AdminModelMonitoring = {
  totals: {
    total_predictions: number;
    successful_predictions: number;
    failed_predictions: number;
    success_rate_percent: number;
  };
  latency: {
    average_latency_ms?: number;
    max_latency_ms?: number;
    min_latency_ms?: number;
  };
  daily_usage: AdminDailyUsage[];
  ai_service: {
    status?: string;
    message?: string;
    [key: string]: unknown;
  };
  model: {
    status?: string;
    message?: string;
    model_name?: string;
    model_file?: string;
    [key: string]: unknown;
  };
};

export type AdminUserUpdate = Partial<
  Pick<AdminUser, "name" | "role" | "status" | "phone" | "location">
>;

export type AdminUserCreate = Pick<AdminUser, "name" | "email" | "role" | "status"> & {
  password: string;
  phone?: string;
  location?: string;
};

function buildQuery(params: Record<string, string | number | undefined>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") {
      query.set(key, String(value));
    }
  }
  const queryString = query.toString();
  return queryString ? `?${queryString}` : "";
}

export function getAdminUsers(
  token: string,
  params: {
    page?: number;
    limit?: number;
    search?: string;
    role?: AdminUserRoleFilter;
    status?: AdminUserStatusFilter;
  } = {},
) {
  return apiGet<AdminUsersResponse>(
    `/admin/users${buildQuery({
      page: params.page ?? 1,
      limit: params.limit ?? 8,
      search: params.search,
      role: params.role === "all" ? undefined : params.role,
      status: params.status === "all" ? undefined : params.status,
    })}`,
    token,
  );
}

export function createAdminUser(token: string, payload: AdminUserCreate) {
  return apiPost<{ user: AdminUser }, AdminUserCreate>("/admin/users", token, payload);
}

export function updateAdminUser(token: string, userId: string, payload: AdminUserUpdate) {
  return apiPatch<{ user: AdminUser }, AdminUserUpdate>(`/admin/users/${userId}`, token, payload);
}

export function deleteAdminUser(token: string, userId: string) {
  return apiDelete(`/admin/users/${userId}`, token);
}

export function getAdminPredictions(
  token: string,
  params: {
    page?: number;
    limit?: number;
    search?: string;
    status?: AdminPredictionStatusFilter;
  } = {},
) {
  return apiGet<AdminPredictionsResponse>(
    `/admin/predictions${buildQuery({
      page: params.page ?? 1,
      limit: params.limit ?? 8,
      search: params.search,
      status: params.status === "all" ? undefined : params.status,
    })}`,
    token,
  );
}

export function deleteAdminPrediction(token: string, predictionId: string) {
  return apiDelete(`/admin/predictions/${predictionId}`, token);
}

export function getAdminModelMonitoring(token: string) {
  return apiGet<AdminModelMonitoring>("/admin/model-monitoring", token);
}
