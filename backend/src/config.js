import dotenv from "dotenv";

dotenv.config({ quiet: true });

const toNumber = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const parseCorsOrigin = (value) => {
  if (!value || value === "*") {
    return value === "*" ? "*" : "http://localhost:3000";
  }

  const origins = value
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  return origins.length > 1 ? origins : origins[0];
};

export const config = {
  env: process.env.NODE_ENV ?? "development",
  port: toNumber(process.env.PORT, 5000),
  corsOrigin: parseCorsOrigin(process.env.CORS_ORIGIN),
  redisUrl: process.env.REDIS_URL ?? "",
  rateLimitWindowMs: toNumber(process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
  rateLimitMax: toNumber(process.env.RATE_LIMIT_MAX, 300),
  aiServiceUrl: (process.env.AI_SERVICE_URL ?? "http://127.0.0.1:8000").replace(/\/$/, ""),
  aiRequestTimeoutMs: toNumber(process.env.AI_REQUEST_TIMEOUT_MS, 15000),
  mongoUri: process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017/land_price_prediction",
  jwtSecret: process.env.JWT_SECRET ?? "development-only-change-this-secret",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? "7d",
  bcryptSaltRounds: toNumber(process.env.BCRYPT_SALT_ROUNDS, 12),
};

export const validateConfig = () => {
  const errors = [];

  if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) {
    errors.push("PORT must be an integer between 1 and 65535.");
  }

  if (!Number.isInteger(config.aiRequestTimeoutMs) || config.aiRequestTimeoutMs < 1000) {
    errors.push("AI_REQUEST_TIMEOUT_MS must be at least 1000.");
  }

  if (!Number.isInteger(config.bcryptSaltRounds) || config.bcryptSaltRounds < 8) {
    errors.push("BCRYPT_SALT_ROUNDS must be at least 8.");
  }

  if (!Number.isInteger(config.rateLimitWindowMs) || config.rateLimitWindowMs < 1000) {
    errors.push("RATE_LIMIT_WINDOW_MS must be at least 1000.");
  }

  if (!Number.isInteger(config.rateLimitMax) || config.rateLimitMax < 1) {
    errors.push("RATE_LIMIT_MAX must be at least 1.");
  }

  if (config.env === "production" && config.jwtSecret === "development-only-change-this-secret") {
    errors.push("JWT_SECRET must be set to a strong secret in production.");
  }

  if (errors.length) {
    throw new Error(`Invalid backend configuration: ${errors.join(" ")}`);
  }
};
