import { apiGet } from "@/lib/auth-api";

export type PredictionStatus = "success" | "failed";

export type PredictionOutput = {
  predicted_price_per_perch?: number;
  estimated_total_price?: number;
  prediction_unit?: string;
  currency?: string;
  model_name?: string;
  model_file?: string;
};

export type PredictionValue = string | number | boolean | null | undefined;
export type PredictionValueMap = Record<string, PredictionValue>;

export type PredictionRecord = {
  _id: string;
  input: PredictionValueMap & {
    village?: string;
    District?: string;
    Perches?: number;
    Land_Type?: string;
    Distance_To_Town_km?: number;
  };
  enrichedInput?: PredictionValueMap | null;
  output?: PredictionOutput;
  status: PredictionStatus;
  errorMessage?: string;
  modelName?: string;
  latencyMs: number;
  createdAt: string;
  updatedAt?: string;
};

export type DashboardSummary = {
  user: {
    id: string;
    name: string;
    email: string;
    role: "user" | "admin";
  };
  stats: {
    total_predictions: number;
    successful_predictions: number;
    failed_predictions: number;
  };
  recent_predictions: PredictionRecord[];
};

export type PredictionHistoryResponse = {
  page: number;
  limit: number;
  total: number;
  items: PredictionRecord[];
};

export type PredictionHistoryParams = {
  page?: number;
  limit?: number;
  status?: PredictionStatus | "all";
  search?: string;
};

export function getDashboardSummary(token: string) {
  return apiGet<DashboardSummary>("/dashboard", token);
}

export function getPredictionHistory(
  token: string,
  paramsOrLimit: PredictionHistoryParams | number = 100,
) {
  const params = typeof paramsOrLimit === "number" ? { page: 1, limit: paramsOrLimit } : paramsOrLimit;
  const query = new URLSearchParams();
  query.set("page", String(params.page ?? 1));
  query.set("limit", String(params.limit ?? 20));
  if (params.status && params.status !== "all") {
    query.set("status", params.status);
  }
  if (params.search?.trim()) {
    query.set("search", params.search.trim());
  }

  return apiGet<PredictionHistoryResponse>(`/predictions/history?${query.toString()}`, token);
}

export function getPredictionDetails(token: string, predictionId: string) {
  return apiGet<PredictionRecord>(`/predictions/${predictionId}`, token);
}
