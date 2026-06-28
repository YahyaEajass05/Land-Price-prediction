import { z } from "zod";

import { apiGet, apiPost } from "@/lib/auth-api";
import type { PredictionOutput } from "@/lib/dashboard-api";

export const villages = [
  "Alawwa",
  "Bingiriya",
  "Dambadeniya",
  "Galgamuwa",
  "Hiripitiya",
  "Ibbagamuwa",
  "Kuliyapitiya",
  "Maho",
  "Mawathagama",
  "Melsiripura",
  "Narammala",
  "Nikaweratiya",
  "Pannala",
  "Polgahawela",
  "Ridigama",
  "Wariyapola",
] as const;

export const landTypes = ["Residential", "Commercial", "Mixed", "Agricultural"] as const;
export const deedTypes = [
  "Clear Deed",
  "Freehold Deed",
  "Grant Deed",
  "Leasehold Deed",
  "Permit Land",
  "Transfer Deed",
] as const;
export const treeFallbackOptions = [
  "Arecanut",
  "Banana",
  "Breadfruit",
  "Cashew",
  "Coconut",
  "Guava",
  "Jackfruit",
  "Mango",
  "Neem",
  "No major trees",
  "Paddy",
  "Palmyrah",
  "Pepper",
  "Rambutan",
  "Teak",
] as const;

const requiredText = (message: string) => z.string().trim().min(1, message);

export const predictionFormSchema = z.object({
  village: z.enum(villages, "Select a village."),
  Perches: z
    .number("Enter land size in perches.")
    .positive("Land size must be greater than 0.")
    .max(1000, "Land size looks too high. Use 1000 perches or less."),
  Land_Type: z.enum(landTypes, "Select a land type."),
  deed: z.enum(deedTypes, "Select a deed type."),
  Road_Access: z.enum(["Yes", "No"], "Select road access."),
  Electricity: z.enum(["Available", "Not Available"], "Select electricity availability."),
  Water: z.enum(["Available", "Not Available"], "Select water availability."),
  Distance_To_Town_km: z
    .number("Enter distance to town.")
    .min(0, "Distance cannot be negative.")
    .max(100, "Distance looks too high. Use 100 km or less."),
  school_distance_km: z
    .number("Enter school distance.")
    .min(0, "Distance cannot be negative.")
    .max(100, "Distance looks too high. Use 100 km or less."),
  supermart_distance_km: z
    .number("Enter supermarket distance.")
    .min(0, "Distance cannot be negative.")
    .max(100, "Distance looks too high. Use 100 km or less."),
  trees: requiredText("Describe trees or enter None.").max(120, "Trees must be 120 characters or fewer."),
});

export type PredictionFormInput = z.infer<typeof predictionFormSchema>;

export type LandPredictionPayload = PredictionFormInput & {
  District: "Kurunegala";
  record_origin: "Original";
  land_size_category: "Large" | "Medium" | "Small";
  town_access_category: "Far" | "Moderate" | "Near";
  school_access_category: "Moderate" | "Near";
  supermart_access_category: "Far" | "Moderate" | "Near";
  infrastructure_score: number;
  listing_quality_score: number;
};

export type LandPredictionResponse = PredictionOutput & {
  prediction_id: string;
  predicted_price_per_perch: number;
  estimated_total_price: number;
  prediction_unit: string;
  currency: string;
  model_name: string;
  model_file: string;
  input_features_used: Record<string, string | number>;
};

export type PredictionHealth = {
  status: string;
  backend: string;
  ai_service?: {
    status?: string;
    model_loaded?: boolean;
    model_file?: string;
    message?: string;
  };
};

export type ModelInfo = {
  model_file?: string;
  model_name?: string;
  prediction_unit?: string;
  quality_gate?: string;
  quality_gate_passed?: boolean;
  feature_columns?: string[];
  target_price_bounds?: {
    min_price_per_perch?: number;
    max_price_per_perch?: number;
  };
};

export type PredictionOptions = {
  dataset?: string;
  row_count?: number;
  villages?: string[];
  land_types?: string[];
  deed_types?: string[];
  tree_options?: string[];
  tree_combinations?: string[];
};

function categoryFromDistance(distance: number): "Far" | "Moderate" | "Near" {
  if (distance <= 3) {
    return "Near";
  }
  if (distance <= 8) {
    return "Moderate";
  }
  return "Far";
}

function schoolCategory(distance: number): "Moderate" | "Near" {
  return distance <= 3 ? "Near" : "Moderate";
}

function landSizeCategory(perches: number): "Large" | "Medium" | "Small" {
  if (perches >= 80) {
    return "Large";
  }
  if (perches >= 20) {
    return "Medium";
  }
  return "Small";
}

function listingQualityScore(values: PredictionFormInput, infrastructureScore: number) {
  const deedScore = values.deed === "Permit Land" || values.deed === "Leasehold Deed" ? 10 : 22;
  const accessScore = Math.max(0, 28 - values.Distance_To_Town_km * 1.8);
  const serviceScore = infrastructureScore * 14;
  const descriptionScore = values.trees.trim().length > 4 ? 12 : 4;
  const landTypeScore = values.Land_Type === "Commercial" ? 16 : values.Land_Type === "Mixed" ? 12 : 10;

  return Math.max(0, Math.min(120, Math.round(deedScore + accessScore + serviceScore + descriptionScore + landTypeScore)));
}

export function buildLandPredictionPayload(values: PredictionFormInput): LandPredictionPayload {
  const infrastructureScore = [
    values.Road_Access === "Yes",
    values.Electricity === "Available",
    values.Water === "Available",
  ].filter(Boolean).length;

  return {
    ...values,
    District: "Kurunegala",
    record_origin: "Original",
    land_size_category: landSizeCategory(values.Perches),
    town_access_category: categoryFromDistance(values.Distance_To_Town_km),
    school_access_category: schoolCategory(values.school_distance_km),
    supermart_access_category: categoryFromDistance(values.supermart_distance_km),
    infrastructure_score: infrastructureScore,
    listing_quality_score: listingQualityScore(values, infrastructureScore),
  };
}

export function submitPrediction(token: string, values: PredictionFormInput) {
  return apiPost<LandPredictionResponse, LandPredictionPayload>(
    "/predict",
    token,
    buildLandPredictionPayload(values),
  );
}

export function getPredictionHealth() {
  return fetch(`${process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:5000/api"}/health`, {
    method: "GET",
  }).then(async (response) => {
    const body = (await response.json().catch(() => ({}))) as PredictionHealth;
    if (!response.ok) {
      throw new Error(body.ai_service?.message ?? "Prediction service health check failed.");
    }
    return body;
  });
}

export function getPredictionModelInfo(token: string) {
  return apiGet<ModelInfo>("/model-info", token);
}

export function getPredictionOptions(token: string) {
  return apiGet<PredictionOptions>("/prediction-options", token);
}
