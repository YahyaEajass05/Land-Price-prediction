import cors from "cors";
import express from "express";
import morgan from "morgan";

import { config } from "./config.js";
import { errorHandler, notFoundHandler } from "./middleware/error.middleware.js";
import { createRateLimiter } from "./middleware/rateLimiter.middleware.js";
import adminRouter from "./routes/admin.routes.js";
import authRouter from "./routes/auth.routes.js";
import dashboardRouter from "./routes/dashboard.routes.js";
import predictionRouter from "./routes/prediction.routes.js";

export const app = express();
const apiRateLimiter = await createRateLimiter();

app.use(
  cors({
    origin: config.corsOrigin === "*" ? true : config.corsOrigin,
    allowedHeaders: ["Content-Type", "Authorization"],
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
  }),
);
app.use(express.json({ limit: "1mb" }));
app.use(morgan(config.env === "production" ? "combined" : "dev"));
app.use(apiRateLimiter);

app.get("/", (_req, res) => {
  res.json({
    service: "land-price-prediction-backend",
    status: "ok",
  });
});

app.use("/api/auth", authRouter);
app.use("/api", predictionRouter);
app.use("/api", dashboardRouter);
app.use("/api/admin", adminRouter);

app.use(notFoundHandler);
app.use(errorHandler);
