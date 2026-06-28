import rateLimit from "express-rate-limit";
import { RedisStore } from "rate-limit-redis";
import { createClient } from "redis";

import { config } from "../config.js";

let redisClient;

const baseRateLimitOptions = {
  windowMs: config.rateLimitWindowMs,
  limit: config.rateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "TooManyRequests",
    message: "Too many requests. Please try again later.",
  },
};

const createMemoryRateLimiter = () => rateLimit(baseRateLimitOptions);

export const createRateLimiter = async () => {
  if (!config.redisUrl) {
    return createMemoryRateLimiter();
  }

  try {
    redisClient = createClient({ url: config.redisUrl });
    redisClient.on("error", (error) => {
      console.error(`Redis rate-limit client error: ${error.message}`);
    });
    await redisClient.connect();

    return rateLimit({
      ...baseRateLimitOptions,
      store: new RedisStore({
        prefix: "land-price-backend:rate-limit:",
        sendCommand: (...args) => redisClient.sendCommand(args),
      }),
    });
  } catch (error) {
    console.error(`Redis rate-limit store unavailable. Falling back to memory store: ${error.message}`);
    await redisClient?.disconnect().catch(() => undefined);
    redisClient = undefined;
    return createMemoryRateLimiter();
  }
};

export const closeRateLimitStore = async () => {
  await redisClient?.quit().catch(() => undefined);
  redisClient = undefined;
};
