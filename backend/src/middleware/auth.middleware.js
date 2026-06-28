import { ApiError } from "../utils/ApiError.js";
import { verifyAccessToken } from "../utils/jwt.js";
import { User } from "../models/User.js";

export const requireAuth = async (req, _res, next) => {
  try {
    const header = req.headers.authorization ?? "";
    const [scheme, token] = header.split(" ");
    if (scheme !== "Bearer" || !token) {
      throw new ApiError(401, "Authentication token is required.");
    }

    const payload = verifyAccessToken(token);
    const user = await User.findById(payload.sub);
    if (!user || user.status !== "active") {
      throw new ApiError(401, "User is not authorized.");
    }

    req.user = user;
    return next();
  } catch (error) {
    return next(error.statusCode ? error : new ApiError(401, "Invalid or expired token."));
  }
};

export const requireAdmin = (req, _res, next) => {
  if (req.user?.role !== "admin") {
    return next(new ApiError(403, "Admin access is required."));
  }
  return next();
};
