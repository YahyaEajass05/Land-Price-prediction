import assert from "node:assert/strict";
import test from "node:test";

import { config, validateConfig } from "../src/config.js";
import { errorHandler } from "../src/middleware/error.middleware.js";
import { createRateLimiter } from "../src/middleware/rateLimiter.middleware.js";
import { assertObjectId } from "../src/utils/ids.js";
import { landPredictionSchema, parsePagination } from "../src/validators/prediction.validator.js";

const validPredictionPayload = {
  District: "Kurunegala",
  village: "Polgahawela",
  Perches: 25,
  Road_Access: "Yes",
  Electricity: "Available",
  Water: "Available",
  Distance_To_Town_km: 4.5,
  Land_Type: "Residential",
  trees: "Coconut, Mango",
  school_distance_km: 2.5,
  supermart_distance_km: 4.0,
  deed: "Clear Deed",
  record_origin: "Original",
  land_size_category: "Medium",
  town_access_category: "Moderate",
  school_access_category: "Near",
  supermart_access_category: "Moderate",
  infrastructure_score: 3,
  listing_quality_score: 65,
};

test("prediction validator accepts the AI service payload", () => {
  const parsed = landPredictionSchema.safeParse(validPredictionPayload);
  assert.equal(parsed.success, true);
});

test("prediction validator rejects unknown fields", () => {
  const parsed = landPredictionSchema.safeParse({
    ...validPredictionPayload,
    price_per_perch: 123,
  });

  assert.equal(parsed.success, false);
});

test("pagination falls back for invalid query values and caps large limits", () => {
  assert.deepEqual(parsePagination({ page: "abc", limit: "-4" }), {
    page: 1,
    limit: 20,
    skip: 0,
  });

  assert.deepEqual(parsePagination({ page: "3", limit: "1000" }), {
    page: 3,
    limit: 100,
    skip: 200,
  });
});

test("object id helper rejects malformed ids with a client error", () => {
  assert.doesNotThrow(() => assertObjectId("507f1f77bcf86cd799439011"));

  assert.throws(
    () => assertObjectId("not-an-id", "prediction id"),
    /prediction id must be a valid MongoDB ObjectId/,
  );
});

test("error middleware maps mongoose cast errors to bad requests", () => {
  let statusCode;
  let body;
  const response = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(payload) {
      body = payload;
      return this;
    },
  };

  errorHandler({ name: "CastError" }, {}, response, () => {});

  assert.equal(statusCode, 400);
  assert.equal(body.error, "InvalidIdentifier");
});

test("current default configuration is valid for development", () => {
  assert.equal(config.env, process.env.NODE_ENV ?? "development");
  assert.doesNotThrow(() => validateConfig());
});

test("rate limiter middleware can be created without Redis configured", async () => {
  const limiter = await createRateLimiter();
  assert.equal(typeof limiter, "function");
});
