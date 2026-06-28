import { config } from "../config.js";
import { ApiError } from "../utils/ApiError.js";

export const callAiService = async (path, options = {}) => {
  let response;
  try {
    response = await fetch(`${config.aiServiceUrl}${path}`, {
      ...options,
      signal: AbortSignal.timeout(config.aiRequestTimeoutMs),
      headers: {
        "content-type": "application/json",
        ...(options.headers ?? {}),
      },
    });
  } catch (error) {
    throw new ApiError(503, "AI prediction service is unavailable.", {
      cause: error.message,
      aiServiceUrl: config.aiServiceUrl,
    });
  }

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(
      response.status,
      body.detail ?? body.message ?? "AI service request failed.",
      body,
    );
  }
  return body;
};

export const getAiHealth = async () => callAiService("/health", { method: "GET" });

export const getAiModelInfo = async () => callAiService("/model-info", { method: "GET" });

export const getAiDatasetOptions = async () =>
  callAiService("/dataset-options", { method: "GET" });

export const requestPrediction = async (payload) =>
  callAiService("/predict", {
    method: "POST",
    body: JSON.stringify(payload),
  });
