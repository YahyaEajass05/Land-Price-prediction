import { Router } from "express";
import { z } from "zod";

import { requireAdmin, requireAuth } from "../middleware/auth.middleware.js";
import { Prediction } from "../models/Prediction.js";
import { User } from "../models/User.js";
import { getAiHealth, getAiModelInfo } from "../services/ai.service.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { requireObjectIdParam } from "../utils/ids.js";
import { parsePagination } from "../validators/prediction.validator.js";

const router = Router();

router.use(requireAuth, requireAdmin);

const userUpdateSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    role: z.enum(["user", "admin"]).optional(),
    status: z.enum(["active", "disabled"]).optional(),
    phone: z.string().trim().max(30).optional(),
    location: z.string().trim().max(120).optional(),
  })
  .strict();

const userCreateSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    email: z.email().toLowerCase(),
    password: z.string().min(8).max(128),
    role: z.enum(["user", "admin"]).optional().default("user"),
    status: z.enum(["active", "disabled"]).optional().default("active"),
    phone: z.string().trim().max(30).optional().default(""),
    location: z.string().trim().max(120).optional().default(""),
  })
  .strict();

const userRoleFilterSchema = z.enum(["all", "user", "admin"]);
const userStatusFilterSchema = z.enum(["all", "active", "disabled"]);
const predictionStatusSchema = z.enum(["success", "failed"]);

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const assertAdminAccountRemains = async (targetUser, updates) => {
  const targetIsActiveAdmin = targetUser.role === "admin" && targetUser.status === "active";
  const targetWouldStopBeingActiveAdmin =
    updates.role === "user" || updates.status === "disabled";

  if (!targetIsActiveAdmin || !targetWouldStopBeingActiveAdmin) {
    return;
  }

  const otherActiveAdmins = await User.countDocuments({
    _id: { $ne: targetUser._id },
    role: "admin",
    status: "active",
  });

  if (otherActiveAdmins === 0) {
    throw new ApiError(400, "At least one active admin account must remain.");
  }
};

router.get(
  "/users",
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query);
    const search = String(req.query.search ?? "").trim();
    const role = String(req.query.role ?? "all");
    const status = String(req.query.status ?? "all");
    const parsedRole = userRoleFilterSchema.safeParse(role);
    const parsedStatus = userStatusFilterSchema.safeParse(status);

    if (!parsedRole.success) {
      throw new ApiError(400, "User role filter must be all, user, or admin.");
    }

    if (!parsedStatus.success) {
      throw new ApiError(400, "User status filter must be all, active, or disabled.");
    }

    const filter = {};
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
      ];
    }
    if (parsedRole.data !== "all") {
      filter.role = parsedRole.data;
    }
    if (parsedStatus.data !== "all") {
      filter.status = parsedStatus.data;
    }

    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const [items, total, totalUsers, activeUsers, disabledUsers, adminUsers, newUsersLast30Days] =
      await Promise.all([
        User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
        User.countDocuments(filter),
        User.countDocuments(),
        User.countDocuments({ status: "active" }),
        User.countDocuments({ status: "disabled" }),
        User.countDocuments({ role: "admin" }),
        User.countDocuments({ createdAt: { $gte: thirtyDaysAgo } }),
      ]);

    res.json({
      page,
      limit,
      total,
      items,
      summary: {
        total_users: totalUsers,
        active_users: activeUsers,
        disabled_users: disabledUsers,
        admin_users: adminUsers,
        new_users_last_30_days: newUsersLast30Days,
      },
    });
  }),
);

router.post(
  "/users",
  asyncHandler(async (req, res) => {
    const parsed = userCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ApiError(400, "Invalid user creation request.", parsed.error.flatten());
    }

    const existingUser = await User.findOne({ email: parsed.data.email });
    if (existingUser) {
      throw new ApiError(409, "Email is already registered.");
    }

    const user = await User.create(parsed.data);
    res.status(201).json({ user: user.toSafeObject() });
  }),
);

router.patch(
  "/users/:id",
  requireObjectIdParam("id"),
  asyncHandler(async (req, res) => {
    const parsed = userUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ApiError(400, "Invalid user update request.", parsed.error.flatten());
    }

    const user = await User.findById(req.params.id);
    if (!user) {
      throw new ApiError(404, "User was not found.");
    }

    await assertAdminAccountRemains(user, parsed.data);
    Object.assign(user, parsed.data);
    await user.save();
    res.json({ user: user.toSafeObject() });
  }),
);

router.delete(
  "/users/:id",
  requireObjectIdParam("id"),
  asyncHandler(async (req, res) => {
    if (req.params.id === req.user._id.toString()) {
      throw new ApiError(400, "You cannot delete your own admin account.");
    }

    const user = await User.findByIdAndDelete(req.params.id);
    if (!user) {
      throw new ApiError(404, "User was not found.");
    }
    await Prediction.deleteMany({ user: user._id });
    res.status(204).send();
  }),
);

router.get(
  "/predictions",
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query);
    const status = req.query.status ? String(req.query.status) : undefined;
    if (status && !predictionStatusSchema.safeParse(status).success) {
      throw new ApiError(400, "Prediction status must be either success or failed.");
    }
    const search = String(req.query.search ?? "").trim();
    const filter = status ? { status } : {};

    if (search) {
      const pattern = new RegExp(escapeRegex(search), "i");
      const matchingUsers = await User.find({
        $or: [{ name: pattern }, { email: pattern }],
      }).select("_id");
      filter.$or = [
        { "input.village": pattern },
        { "input.District": pattern },
        { "input.Land_Type": pattern },
        { modelName: pattern },
        { "output.model_name": pattern },
        { user: { $in: matchingUsers.map((user) => user._id) } },
      ];
    }

    const [items, total, totalPredictions, successfulPredictions, failedPredictions, latencyStats] =
      await Promise.all([
        Prediction.find(filter)
          .populate("user", "name email role status")
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit),
        Prediction.countDocuments(filter),
        Prediction.countDocuments(),
        Prediction.countDocuments({ status: "success" }),
        Prediction.countDocuments({ status: "failed" }),
        Prediction.aggregate([
          {
            $group: {
              _id: null,
              average_latency_ms: { $avg: "$latencyMs" },
              max_latency_ms: { $max: "$latencyMs" },
              min_latency_ms: { $min: "$latencyMs" },
            },
          },
        ]),
      ]);

    const latency = latencyStats[0] ?? {
      average_latency_ms: 0,
      max_latency_ms: 0,
      min_latency_ms: 0,
    };

    res.json({
      page,
      limit,
      total,
      items,
      summary: {
        total_predictions: totalPredictions,
        successful_predictions: successfulPredictions,
        failed_predictions: failedPredictions,
        success_rate_percent: totalPredictions
          ? Number(((successfulPredictions / totalPredictions) * 100).toFixed(2))
          : 0,
        average_latency_ms: latency.average_latency_ms ?? 0,
        max_latency_ms: latency.max_latency_ms ?? 0,
        min_latency_ms: latency.min_latency_ms ?? 0,
      },
    });
  }),
);

router.delete(
  "/predictions/:id",
  requireObjectIdParam("id"),
  asyncHandler(async (req, res) => {
    const prediction = await Prediction.findByIdAndDelete(req.params.id);
    if (!prediction) {
      throw new ApiError(404, "Prediction was not found.");
    }
    res.status(204).send();
  }),
);

router.get(
  "/model-monitoring",
  asyncHandler(async (_req, res) => {
    const [
      totalPredictions,
      successfulPredictions,
      failedPredictions,
      latencyStats,
      dailyUsage,
      modelInfoResult,
      aiHealthResult,
    ] = await Promise.allSettled([
      Prediction.countDocuments(),
      Prediction.countDocuments({ status: "success" }),
      Prediction.countDocuments({ status: "failed" }),
      Prediction.aggregate([
        {
          $group: {
            _id: null,
            average_latency_ms: { $avg: "$latencyMs" },
            max_latency_ms: { $max: "$latencyMs" },
            min_latency_ms: { $min: "$latencyMs" },
          },
        },
      ]),
      Prediction.aggregate([
        {
          $group: {
            _id: {
              $dateToString: {
                format: "%Y-%m-%d",
                date: "$createdAt",
              },
            },
            count: { $sum: 1 },
            successful: {
              $sum: { $cond: [{ $eq: ["$status", "success"] }, 1, 0] },
            },
            failed: {
              $sum: { $cond: [{ $eq: ["$status", "failed"] }, 1, 0] },
            },
          },
        },
        { $sort: { _id: -1 } },
        { $limit: 14 },
      ]),
      getAiModelInfo(),
      getAiHealth(),
    ]);

    const successful = successfulPredictions.value ?? 0;
    const failed = failedPredictions.value ?? 0;
    const total = totalPredictions.value ?? successful + failed;
    const latency = latencyStats.value?.[0] ?? {
      average_latency_ms: 0,
      max_latency_ms: 0,
      min_latency_ms: 0,
    };

    res.json({
      totals: {
        total_predictions: total,
        successful_predictions: successful,
        failed_predictions: failed,
        success_rate_percent: total ? Number(((successful / total) * 100).toFixed(2)) : 0,
      },
      latency,
      daily_usage: dailyUsage.value ?? [],
      ai_service:
        aiHealthResult.status === "fulfilled"
          ? aiHealthResult.value
          : { status: "unavailable", message: aiHealthResult.reason?.message },
      model:
        modelInfoResult.status === "fulfilled"
          ? { ...modelInfoResult.value, status: modelInfoResult.value.status ?? "available" }
          : { status: "unavailable", message: modelInfoResult.reason?.message },
    });
  }),
);

export default router;
