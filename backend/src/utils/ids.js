import mongoose from "mongoose";

import { ApiError } from "./ApiError.js";

export const assertObjectId = (value, fieldName = "id") => {
  if (!mongoose.Types.ObjectId.isValid(value)) {
    throw new ApiError(400, `${fieldName} must be a valid MongoDB ObjectId.`);
  }
};

export const requireObjectIdParam = (paramName = "id") => (req, _res, next) => {
  try {
    assertObjectId(req.params[paramName], paramName);
    return next();
  } catch (error) {
    return next(error);
  }
};
