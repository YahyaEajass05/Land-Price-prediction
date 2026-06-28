import { Router } from "express";

import { requireAuth } from "../middleware/auth.middleware.js";
import { Prediction } from "../models/Prediction.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const router = Router();

router.get(
  "/dashboard",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userFilter = { user: req.user._id };
    const [totalPredictions, successfulPredictions, failedPredictions, recentPredictions] =
      await Promise.all([
        Prediction.countDocuments(userFilter),
        Prediction.countDocuments({ ...userFilter, status: "success" }),
        Prediction.countDocuments({ ...userFilter, status: "failed" }),
        Prediction.find(userFilter).sort({ createdAt: -1 }).limit(5),
      ]);

    res.json({
      user: {
        id: req.user._id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role,
      },
      stats: {
        total_predictions: totalPredictions,
        successful_predictions: successfulPredictions,
        failed_predictions: failedPredictions,
      },
      recent_predictions: recentPredictions,
    });
  }),
);

export default router;
