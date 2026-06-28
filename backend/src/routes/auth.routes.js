import { Router } from "express";
import { z } from "zod";

import { requireAuth } from "../middleware/auth.middleware.js";
import { User } from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { signAccessToken } from "../utils/jwt.js";

const router = Router();

const registerSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    email: z.email().toLowerCase(),
    password: z.string().min(8).max(128),
    phone: z.string().trim().max(30).optional().default(""),
    location: z.string().trim().max(120).optional().default(""),
  })
  .strict();

const loginSchema = z
  .object({
    email: z.email().toLowerCase(),
    password: z.string().min(1),
  })
  .strict();

const profileSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    phone: z.string().trim().max(30).optional(),
    location: z.string().trim().max(120).optional(),
  })
  .strict();

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(8).max(128),
  })
  .strict();

router.post(
  "/register",
  asyncHandler(async (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ApiError(400, "Invalid registration request.", parsed.error.flatten());
    }

    const existingUser = await User.findOne({ email: parsed.data.email });
    if (existingUser) {
      throw new ApiError(409, "Email is already registered.");
    }

    const userCount = await User.estimatedDocumentCount();
    const user = await User.create({
      ...parsed.data,
      role: userCount === 0 ? "admin" : "user",
    });

    const token = signAccessToken(user);
    res.status(201).json({
      token,
      user: user.toSafeObject(),
    });
  }),
);

router.post(
  "/login",
  asyncHandler(async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ApiError(400, "Invalid login request.", parsed.error.flatten());
    }

    const user = await User.findOne({ email: parsed.data.email }).select("+password");
    if (!user || !(await user.comparePassword(parsed.data.password))) {
      throw new ApiError(401, "Invalid email or password.");
    }
    if (user.status !== "active") {
      throw new ApiError(403, "This account is disabled.");
    }

    user.lastLoginAt = new Date();
    await user.save();

    const token = signAccessToken(user);
    res.json({
      token,
      user: user.toSafeObject(),
    });
  }),
);

router.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ user: req.user.toSafeObject() });
  }),
);

router.patch(
  "/profile",
  requireAuth,
  asyncHandler(async (req, res) => {
    const parsed = profileSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ApiError(400, "Invalid profile update request.", parsed.error.flatten());
    }

    Object.assign(req.user, parsed.data);
    await req.user.save();
    res.json({ user: req.user.toSafeObject() });
  }),
);

router.patch(
  "/password",
  requireAuth,
  asyncHandler(async (req, res) => {
    const parsed = passwordSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ApiError(400, "Invalid password update request.", parsed.error.flatten());
    }

    const user = await User.findById(req.user._id).select("+password");
    if (!(await user.comparePassword(parsed.data.currentPassword))) {
      throw new ApiError(401, "Current password is incorrect.");
    }

    user.password = parsed.data.newPassword;
    await user.save();
    res.json({ message: "Password updated successfully." });
  }),
);

export default router;
