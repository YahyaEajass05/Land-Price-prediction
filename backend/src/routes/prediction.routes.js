import { Router } from "express";
import { z } from "zod";

import { requireAuth } from "../middleware/auth.middleware.js";
import { Prediction } from "../models/Prediction.js";
import {
  getAiDatasetOptions,
  getAiHealth,
  getAiModelInfo,
  requestPrediction,
} from "../services/ai.service.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { requireObjectIdParam } from "../utils/ids.js";
import { landPredictionSchema, parsePagination } from "../validators/prediction.validator.js";

const router = Router();
const predictionStatusSchema = z.enum(["success", "failed"]);

router.get(
  "/health",
  asyncHandler(async (_req, res) => {
    let aiService = { status: "unavailable" };
    try {
      aiService = await getAiHealth();
    } catch (error) {
      aiService = {
        status: "unavailable",
        message: error.message,
      };
    }

    res.json({
      status: "ok",
      backend: "express",
      ai_service: aiService,
    });
  }),
);

router.get(
  "/model-info",
  asyncHandler(async (_req, res) => {
    const modelInfo = await getAiModelInfo();
    res.json(modelInfo);
  }),
);

router.get(
  "/prediction-options",
  requireAuth,
  asyncHandler(async (_req, res) => {
    const options = await getAiDatasetOptions();
    res.json(options);
  }),
);

router.post(
  "/predict",
  requireAuth,
  asyncHandler(async (req, res) => {
    const parsed = landPredictionSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ApiError(400, "Invalid land prediction request.", parsed.error.flatten());
    }

    const startedAt = Date.now();
    try {
      const prediction = await requestPrediction(parsed.data);
      const latencyMs = Date.now() - startedAt;
      const savedPrediction = await Prediction.create({
        user: req.user._id,
        input: parsed.data,
        enrichedInput: prediction.input_features_used ?? null,
        output: {
          predicted_price_per_perch: prediction.predicted_price_per_perch,
          estimated_total_price: prediction.estimated_total_price,
          prediction_unit: prediction.prediction_unit,
          currency: prediction.currency,
          model_name: prediction.model_name,
          model_file: prediction.model_file,
        },
        status: "success",
        modelName: prediction.model_name,
        latencyMs,
      });

      return res.status(201).json({
        prediction_id: savedPrediction._id,
        ...prediction,
      });
    } catch (error) {
      await Prediction.create({
        user: req.user._id,
        input: parsed.data,
        status: "failed",
        errorMessage: error.message,
        latencyMs: Date.now() - startedAt,
      });
      throw error;
    }
  }),
);

router.get(
  "/predictions/history",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query);
    const status = req.query.status ? String(req.query.status) : undefined;
    if (status && !predictionStatusSchema.safeParse(status).success) {
      throw new ApiError(400, "Prediction status must be either success or failed.");
    }

    const search = String(req.query.search ?? "").trim();
    const filter = {
      user: req.user._id,
      ...(status ? { status } : {}),
      ...(search
        ? {
            $or: [
              { "input.village": { $regex: search, $options: "i" } },
              { "input.Land_Type": { $regex: search, $options: "i" } },
              { modelName: { $regex: search, $options: "i" } },
              { errorMessage: { $regex: search, $options: "i" } },
            ],
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      Prediction.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      Prediction.countDocuments(filter),
    ]);

    res.json({
      page,
      limit,
      total,
      items,
    });
  }),
);

router.get(
  "/predictions/:id",
  requireAuth,
  requireObjectIdParam("id"),
  asyncHandler(async (req, res) => {
    const prediction = await Prediction.findOne({
      _id: req.params.id,
      user: req.user._id,
    });
    if (!prediction) {
      throw new ApiError(404, "Prediction was not found.");
    }
    res.json(prediction);
  }),
);

export default router;
